#!/usr/bin/env npx tsx
/**
 * SceneFlow Real Estate Production Workflow Kit Builder ($0 AI / $0 GCP Spend)
 *
 * Builds three zero-spend Control Group evaluation deliverables from a single source of truth:
 *   1. 8 true 4K (3840x2160) WebP Presentation Slides (`public/images/property-tours/workflow/slide-01-4k.webp` .. `slide-08-4k.webp`)
 *      compositing real high-resolution portal UI screens & property photography via headless Chrome + sharp.
 *   2. Updated 6-Page Bilingual EN / ไทย Real Estate Agent Control Group Guide PDF
 *      (`docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf` + `public/docs/...`).
 *   3. Studio Presenter Audio Script Pack (`docs/REAL_ESTATE_WORKFLOW_PRESENTATION_SCRIPTS.md`)
 *      for EN / ES / JA / TH drop-in recording (`workflow-slide-01-{lang}.mp3` / `.wav`).
 *
 * Usage:
 *   npx tsx scripts/build-realestate-workflow-kit.ts
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import {
  CURRENCY_LOCALIZED_SLIDE_STEPS,
  WORKFLOW_PRESENTATION_SLIDES,
  getWorkflowCurrencyForLang,
  getWorkflowSlideAudioFilename,
} from '../src/lib/propertyTours/workflowPresentationData'
import type { PropertyLanguageCode } from '../src/lib/propertyTours/types'
import { localizeUsdText } from '../src/lib/i18n/landingCurrency'

const ROOT = process.cwd()
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT_SLIDES_DIR = path.resolve(ROOT, 'public/images/property-tours/workflow')
const OUT_PDF_DOCS = path.resolve(ROOT, 'docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf')
const OUT_PDF_PUBLIC = path.resolve(
  ROOT,
  'public/docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf'
)
const OUT_SCRIPTS_MD = path.resolve(ROOT, 'docs/REAL_ESTATE_WORKFLOW_PRESENTATION_SCRIPTS.md')

function fileToDataUri(relPath: string): string {
  const full = path.resolve(ROOT, relPath)
  if (!fs.existsSync(full)) {
    throw new Error(`Missing local asset: ${relPath}`)
  }
  const ext = path.extname(full).toLowerCase()
  const mime =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
        ? 'image/webp'
        : ext === '.svg'
          ? 'image/svg+xml'
          : 'image/jpeg'
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

interface SlideVisualSpec {
  stepNumber: number
  primaryVisualPath: string
  secondaryVisualPath: string
  tertiaryVisualPath?: string
  visualCaption: string
  metricTop: { label: string; value: string; sub: string }
  metricBottom: { label: string; value: string; sub: string }
  badgeRight: string
}

const SLIDE_VISUAL_SPECS: SlideVisualSpec[] = [
  {
    stepNumber: 1,
    primaryVisualPath: 'public/landing/video-services/portal-screens/01-business-portal.png',
    secondaryVisualPath: 'public/images/property-tours/demo/aerial-coastal-approach.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/great-room-n-coastal.jpg',
    visualCaption: '100% White-Label Client Storefront · Motion Video Target + $29 Blueprint Checkout',
    metricTop: {
      label: 'Entry Blueprint Pass',
      value: '$29',
      sub: '100% credited toward final film or tour',
    },
    metricBottom: {
      label: 'Proportional Range',
      value: '10 → 60 Min',
      sub: '2-Bed Condo (~10–15 min) to Luxury Estate',
    },
    badgeRight: '0% SceneFlow Rev Share',
  },
  {
    stepNumber: 2,
    primaryVisualPath: 'public/landing/video-services/portal-screens/02-auto-intake-email.png',
    secondaryVisualPath: 'public/images/property-tours/demo/great-room-n-coastal.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/pool-n-twilight.jpg',
    visualCaption: '1-Click Real Estate Outline · Rooms + Condo Amenities + Neighborhood & Transit',
    metricTop: {
      label: 'Guided Intake Time',
      value: '~5 Min',
      sub: 'Copy-paste existing MLS / listing sheet',
    },
    metricBottom: {
      label: 'Extended Condo Features',
      value: 'Amenities + Area',
      sub: 'Pool, gym, concierge, walkable cafes & transit',
    },
    badgeRight: 'Zero Scriptwriting Needed',
  },
  {
    stepNumber: 3,
    primaryVisualPath: 'public/landing/video-services/portal-screens/03-storyboard-audio.png',
    secondaryVisualPath: 'public/images/property-tours/demo/kitchen-n-remodel.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/addition-wine-bar.jpg',
    visualCaption: 'Real Estate Blueprint & Audience Resonance™ (AR) Pre-Production Scoring',
    metricTop: {
      label: 'Real Estate AR™ Engine',
      value: '90%+ Target',
      sub: 'Scores Curb Appeal, Flow, Proof & Buyer CTA',
    },
    metricBottom: {
      label: 'Pre-Approval Iteration',
      value: 'Unlimited',
      sub: 'Refine copy & filters before spending render cr',
    },
    badgeRight: 'Built for Property Walkthroughs',
  },
  {
    stepNumber: 4,
    primaryVisualPath: 'public/landing/video-services/portal-screens/06-script-continuity.png',
    secondaryVisualPath: 'public/images/property-tours/demo/great-room-n-original.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/agent-elena-presenter.jpg',
    visualCaption: 'Continuity Portal · Real N/E/S/W Photos + Photo-Matched or Cloned Voice (70+ Langs)',
    metricTop: {
      label: 'Architectural Grounding',
      value: '4 Walls (N/E/S/W)',
      sub: 'Straight vertical lines — zero fisheye distortion',
    },
    metricBottom: {
      label: 'Agent Voice Options',
      value: '1-Click or 20s',
      sub: 'AI Voice From Headshot OR Real Voice Clone',
    },
    badgeRight: 'No On-Site Camera Crew',
  },
  {
    stepNumber: 5,
    primaryVisualPath: 'public/landing/video-services/portal-screens/04-ai-revisions-ar.png',
    secondaryVisualPath: 'public/images/property-tours/demo/kitchen-n-original.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/kitchen-n-remodel.jpg',
    visualCaption: '4K Visual Review + AR Link Scene Director Iteration · Automated $149 Fallback Master',
    metricTop: {
      label: 'Primary Role of 4K',
      value: 'Visual Review',
      sub: 'Fast AR approval pass before Motion Video spend',
    },
    metricBottom: {
      label: 'Automated 4K Fallback',
      value: '$149 · 2–4 Hrs',
      sub: 'Lower-cost final master · minimal PM work',
    },
    badgeRight: 'Iterate Directly via AR Link',
  },
  {
    stepNumber: 6,
    primaryVisualPath: 'public/landing/video-services/portal-screens/07-screening-room.png',
    secondaryVisualPath: 'public/images/property-tours/demo/great-room-event-party.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/primary-suite-ocean.jpg',
    visualCaption: 'PM-Directed Flagship Motion Video Master (16:9) + Vertical Social Promo Reels (9:16)',
    metricTop: {
      label: 'Flagship Target Output',
      value: 'Motion Master',
      sub: 'PM engages after continuity & 4K AR approval',
    },
    metricBottom: {
      label: 'Complete Video Suite',
      value: '16:9 + 9:16',
      sub: 'Master Walkthrough + MLS / IG / TikTok Reels',
    },
    badgeRight: 'Zero Creative Guesswork',
  },
  {
    stepNumber: 7,
    primaryVisualPath: 'public/landing/video-services/portal-screens/05-pm-quote-stripe.png',
    secondaryVisualPath: 'public/images/property-tours/demo/addition-adu-cabana.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/great-room-event-family.jpg',
    visualCaption: 'End-of-Production Customizer (/property-tours) · Branding, Delivery Mode & Iframe Embed',
    metricTop: {
      label: 'Optional Real Estate Add-On',
      value: 'Immersive Tour™',
      sub: 'Interactive 360° portal in addition to videos',
    },
    metricBottom: {
      label: 'Seller / Agent Controls',
      value: '100% White-Label',
      sub: 'Logo, colors, WhatsApp/LINE, Stills vs Motion',
    },
    badgeRight: 'Live at /property-tours',
  },
  {
    stepNumber: 8,
    primaryVisualPath: 'public/images/property-tours/demo/aerial-coastal-approach.jpg',
    secondaryVisualPath: 'public/images/property-tours/demo/kitchen-n-remodel.jpg',
    tertiaryVisualPath: 'public/images/property-tours/demo/addition-adu-cabana.jpg',
    visualCaption: 'Live Buyer Tour (/tour/demo) · 0 cr Playback · Proportional Cost From Condos to Estates',
    metricTop: {
      label: '2-Bed Condo Scope',
      value: '~10–15 Min',
      sub: '3–4 spaces (~20–25% of full estate cost)',
    },
    metricBottom: {
      label: 'Viewer Playback Cost',
      value: '0 Credits',
      sub: 'Unlimited buyers · EN / ES / JA / TH + OG Share',
    },
    badgeRight: 'Live at /tour/demo',
  },
]

function build4kSlideHtml(stepNumber: number, lang: PropertyLanguageCode = 'en'): string {
  const slide = WORKFLOW_PRESENTATION_SLIDES.find((s) => s.stepNumber === stepNumber)!
  const spec = SLIDE_VISUAL_SPECS.find((s) => s.stepNumber === stepNumber)!
  const en = slide.locales.en
  const tx = (s: string) => (lang === 'en' ? s : localizeUsdText(s, lang))
  const currencyMeta = getWorkflowCurrencyForLang(lang)
  const primaryUri = fileToDataUri(spec.primaryVisualPath)
  const secondaryUri = fileToDataUri(spec.secondaryVisualPath)
  const tertiaryUri = spec.tertiaryVisualPath ? fileToDataUri(spec.tertiaryVisualPath) : null
  const presenterUri = fileToDataUri('public/images/property-tours/demo/agent-elena-presenter.jpg')
  const isPortalScreen = spec.primaryVisualPath.includes('portal-screens')

  const progressSteps = WORKFLOW_PRESENTATION_SLIDES.map((s) => {
    const active = s.stepNumber === stepNumber
    const done = s.stepNumber < stepNumber
    return `<div style="flex:1;height:10px;border-radius:999px;background:${
      active ? slide.accentHex : done ? 'rgba(52,211,153,0.55)' : 'rgba(255,255,255,0.12)'
    };"></div>`
  }).join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 3840px;
    height: 2160px;
    overflow: hidden;
    background: radial-gradient(circle at 18% 12%, #10243a 0%, #070b14 48%, #04060b 100%);
    color: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", sans-serif;
  }
  .frame {
    width: 3840px;
    height: 2160px;
    padding: 96px 128px 88px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
  }
  .glow {
    position: absolute;
    width: 1400px;
    height: 900px;
    right: -200px;
    top: -180px;
    background: radial-gradient(circle, ${slide.accentHex}28 0%, transparent 70%);
    pointer-events: none;
  }
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 2px solid rgba(255,255,255,0.1);
    padding-bottom: 36px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 24px;
  }
  .brand-dot {
    width: 28px;
    height: 28px;
    border-radius: 999px;
    background: ${slide.accentHex};
    box-shadow: 0 0 28px ${slide.accentHex};
  }
  .brand-text {
    font-size: 38px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #ffffff;
  }
  .brand-sub {
    font-size: 26px;
    color: #94a3b8;
    font-weight: 500;
    margin-left: 16px;
    padding-left: 24px;
    border-left: 2px solid rgba(255,255,255,0.18);
  }
  .top-badges {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .pill {
    padding: 14px 32px;
    border-radius: 999px;
    font-size: 26px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .pill-accent {
    background: ${slide.accentHex}22;
    border: 2px solid ${slide.accentHex}88;
    color: ${slide.accentHex};
  }
  .pill-muted {
    background: rgba(255,255,255,0.06);
    border: 2px solid rgba(255,255,255,0.16);
    color: #e2e8f0;
  }
  .main {
    display: grid;
    grid-template-columns: 1520px 1fr;
    gap: 96px;
    align-items: stretch;
    flex: 1;
    padding: 58px 0 44px;
  }
  .left {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .stage-eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 18px;
    font-size: 30px;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: ${slide.accentHex};
    margin-bottom: 28px;
  }
  .step-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 68px;
    height: 68px;
    border-radius: 18px;
    background: ${slide.accentHex};
    color: #050810;
    font-size: 34px;
    font-weight: 900;
  }
  h1 {
    font-size: 86px;
    line-height: 1.09;
    font-weight: 800;
    letter-spacing: -0.028em;
    color: #ffffff;
    margin-bottom: 34px;
  }
  .subtitle {
    font-size: 38px;
    line-height: 1.45;
    color: #cbd5e1;
    margin-bottom: 48px;
  }
  .bullets {
    display: flex;
    flex-direction: column;
    gap: 24px;
    margin-bottom: 44px;
  }
  .bullet {
    display: flex;
    align-items: flex-start;
    gap: 24px;
    padding: 28px 34px;
    border-radius: 26px;
    background: rgba(15,23,42,0.72);
    border: 2px solid rgba(255,255,255,0.1);
    font-size: 32px;
    line-height: 1.38;
    color: #f1f5f9;
  }
  .bullet-check {
    width: 44px;
    height: 44px;
    border-radius: 999px;
    background: ${slide.accentHex}28;
    border: 2px solid ${slide.accentHex};
    color: ${slide.accentHex};
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 26px;
    font-weight: 900;
    flex-shrink: 0;
    margin-top: 4px;
  }
  .metrics {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 28px;
  }
  .metric-card {
    padding: 32px 36px;
    border-radius: 28px;
    background: linear-gradient(135deg, rgba(15,23,42,0.92), rgba(7,11,20,0.95));
    border: 2px solid rgba(255,255,255,0.14);
  }
  .metric-label {
    font-size: 24px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: #94a3b8;
    margin-bottom: 12px;
  }
  .metric-value {
    font-size: 56px;
    font-weight: 800;
    color: ${slide.accentHex};
    letter-spacing: -0.02em;
    margin-bottom: 10px;
  }
  .metric-sub {
    font-size: 26px;
    color: #cbd5e1;
    line-height: 1.35;
  }
  .right {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 32px;
  }
  .hero-visual {
    position: relative;
    flex: 1;
    border-radius: 36px;
    overflow: hidden;
    border: 3px solid rgba(255,255,255,0.18);
    background: ${isPortalScreen ? '#070b15' : '#020617'};
    box-shadow: 0 40px 100px rgba(0,0,0,0.75);
  }
  .hero-visual img {
    width: 100%;
    height: 100%;
    object-fit: ${isPortalScreen ? 'contain' : 'cover'};
    object-position: ${isPortalScreen ? 'center 20px' : 'center'};
    padding: ${isPortalScreen ? '18px 20px 104px' : '0'};
    display: block;
  }
  .hero-visual-overlay {
    position: absolute;
    inset: auto 0 0 0;
    padding: 36px 44px;
    background: linear-gradient(to top, rgba(2,6,23,0.96) 0%, rgba(2,6,23,0.68) 65%, transparent 100%);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px;
  }
  .hero-caption {
    font-size: 30px;
    font-weight: 700;
    color: #ffffff;
  }
  .sub-grid {
    display: grid;
    grid-template-columns: ${tertiaryUri ? '1fr 1fr 480px' : '1fr 520px'};
    gap: 28px;
    height: 410px;
  }
  .thumb {
    border-radius: 28px;
    overflow: hidden;
    border: 2px solid rgba(255,255,255,0.16);
    background: #0b1120;
    position: relative;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .presenter-box {
    border-radius: 28px;
    border: 2px solid ${slide.accentHex}66;
    background: linear-gradient(160deg, rgba(15,23,42,0.95), rgba(6,10,18,0.98));
    padding: 28px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .presenter-head {
    display: flex;
    align-items: center;
    gap: 20px;
  }
  .presenter-head img {
    width: 104px;
    height: 104px;
    border-radius: 22px;
    object-fit: cover;
    border: 2px solid ${slide.accentHex};
  }
  .presenter-name {
    font-size: 28px;
    font-weight: 800;
    color: #ffffff;
  }
  .presenter-role {
    font-size: 22px;
    color: ${slide.accentHex};
    font-weight: 600;
    margin-top: 4px;
  }
  .presenter-note {
    font-size: 24px;
    line-height: 1.4;
    color: #cbd5e1;
  }
  .lang-pills {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .lang-pill {
    padding: 8px 18px;
    border-radius: 12px;
    font-size: 20px;
    font-weight: 700;
    background: rgba(255,255,255,0.08);
    color: #e2e8f0;
    border: 1px solid rgba(255,255,255,0.16);
  }
  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 48px;
    padding-top: 28px;
    border-top: 2px solid rgba(255,255,255,0.1);
  }
  .progress-bar {
    display: flex;
    gap: 16px;
    flex: 1;
    max-width: 1800px;
  }
  .footer-meta {
    font-size: 26px;
    color: #94a3b8;
    font-weight: 600;
    white-space: nowrap;
  }
</style>
</head>
<body>
  <div class="frame">
    <div class="glow"></div>
    <div class="topbar">
      <div class="brand">
        <div class="brand-dot"></div>
        <div class="brand-text">SceneFlow Studio · Real Estate Production Workflow</div>
        <div class="brand-sub">4K Visual Presentation (3840×2160)</div>
      </div>
      <div class="top-badges">
        <span class="pill pill-accent">${escapeHtml(tx(spec.badgeRight))}</span>
        ${lang !== 'en' ? `<span class="pill pill-muted">${escapeHtml(currencyMeta.badgeLabel)}</span>` : ''}
        <span class="pill pill-muted">Stage 0${stepNumber} of 08</span>
      </div>
    </div>

    <div class="main">
      <div class="left">
        <div>
          <div class="stage-eyebrow">
            <span class="step-num">0${stepNumber}</span>
            <span>${escapeHtml(tx(en.stageTag))}</span>
          </div>
          <h1>${escapeHtml(tx(en.title))}</h1>
          <p class="subtitle">${escapeHtml(tx(en.subtitle))}</p>
          <div class="bullets">
            ${en.bullets
              .map(
                (b) => `<div class="bullet">
                <span class="bullet-check">✓</span>
                <span>${escapeHtml(tx(b))}</span>
              </div>`
              )
              .join('')}
          </div>
        </div>
        <div class="metrics">
          <div class="metric-card">
            <div class="metric-label">${escapeHtml(tx(spec.metricTop.label))}</div>
            <div class="metric-value">${escapeHtml(tx(spec.metricTop.value))}</div>
            <div class="metric-sub">${escapeHtml(tx(spec.metricTop.sub))}</div>
          </div>
          <div class="metric-card">
            <div class="metric-label">${escapeHtml(tx(spec.metricBottom.label))}</div>
            <div class="metric-value">${escapeHtml(tx(spec.metricBottom.value))}</div>
            <div class="metric-sub">${escapeHtml(tx(spec.metricBottom.sub))}</div>
          </div>
        </div>
      </div>

      <div class="right">
        <div class="hero-visual">
          <img src="${primaryUri}" alt="${escapeHtml(tx(en.title))}" />
          <div class="hero-visual-overlay">
            <div class="hero-caption">${escapeHtml(tx(spec.visualCaption))}</div>
            <span class="pill pill-accent">4K Grounded</span>
          </div>
        </div>
        <div class="sub-grid">
          <div class="thumb"><img src="${secondaryUri}" alt="Property preview" /></div>
          ${tertiaryUri ? `<div class="thumb"><img src="${tertiaryUri}" alt="Secondary preview" /></div>` : ''}
          <div class="presenter-box">
            <div class="presenter-head">
              <img src="${presenterUri}" alt="Elena Vance" />
              <div>
                <div class="presenter-name">Elena Vance</div>
                <div class="presenter-role">Workflow Presenter</div>
              </div>
            </div>
            <p class="presenter-note">Multilingual audio &amp; synchronized captions across 4 agent languages.</p>
            <div class="lang-pills">
              <span class="lang-pill">EN</span>
              <span class="lang-pill">ES</span>
              <span class="lang-pill">JA</span>
              <span class="lang-pill">ไทย</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="footer">
      <div class="footer-meta">sceneflowai.studio/property-tours/workflow</div>
      <div class="progress-bar">${progressSteps}</div>
      <div class="footer-meta">2-Bed Condo (10 min) → Luxury Estate (60 min) · 0 cr Playback</div>
    </div>
  </div>
</body>
</html>`
}

function buildUpdatedBilingualPdfHtml(): string {
  const heroImg = fileToDataUri('public/images/property-tours/demo/aerial-coastal-approach.jpg')
  const origImg = fileToDataUri('public/images/property-tours/demo/kitchen-n-original.jpg')
  const remodelImg = fileToDataUri('public/images/property-tours/demo/kitchen-n-remodel.jpg')
  const eventImg = fileToDataUri('public/images/property-tours/demo/great-room-event-party.jpg')
  const aduImg = fileToDataUri('public/images/property-tours/demo/addition-adu-cabana.jpg')
  const agentImg = fileToDataUri('public/images/property-tours/demo/agent-elena-presenter.jpg')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  @page { size: letter portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Thonburi", "Sarabun", "Noto Sans Thai", "Inter", sans-serif;
    color: #0f172a;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 8.5in;
    height: 11in;
    position: relative;
    overflow: hidden;
    page-break-after: always;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: #ffffff;
  }
  .page:last-child { page-break-after: auto; }
  .hero-header {
    background: linear-gradient(135deg, #0b132b 0%, #0f1f3d 55%, #0a192f 100%);
    color: #ffffff;
    padding: 26px 34px 22px;
  }
  .top-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
  }
  .logo {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 800;
    font-size: 13px;
  }
  .dot { width: 10px; height: 10px; border-radius: 3px; background: #06b6d4; display: inline-block; }
  .tag-pill {
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid rgba(34,211,238,0.45);
    background: rgba(6,182,212,0.16);
    color: #67e8f9;
  }
  .hero-h1 { font-size: 24px; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; }
  .hero-th { font-size: 13px; font-weight: 700; color: #67e8f9; margin-top: 4px; }
  .hero-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 12px; font-size: 10px; line-height: 1.45; color: #cbd5e1; }
  .hero-cols strong { color: #ffffff; display: block; margin-bottom: 2px; font-size: 10.5px; }
  .body-pad { padding: 18px 34px 14px; flex: 1; display: flex; flex-direction: column; gap: 12px; }
  .page-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 16px 34px 10px;
    border-bottom: 1px solid #e2e8f0;
  }
  .page-bar-right { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #0284c7; }
  .eyebrow { font-size: 9.5px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #0284c7; margin-bottom: 3px; }
  .section-h2 { font-size: 19px; font-weight: 800; color: #0f172a; line-height: 1.18; }
  .section-th { font-size: 11px; font-weight: 700; color: #0369a1; margin-top: 2px; }
  .hero-photo {
    position: relative;
    height: 188px;
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid #cbd5e1;
  }
  .hero-photo img { width: 100%; height: 100%; object-fit: cover; }
  .hero-photo-cap {
    position: absolute;
    inset: auto 0 0 0;
    background: linear-gradient(to top, rgba(2,6,23,0.92), transparent);
    color: #fff;
    padding: 12px 14px 10px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
  }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .kpi {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 9px 10px;
    background: #f8fafc;
  }
  .kpi-val { font-size: 15px; font-weight: 800; color: #0284c7; }
  .kpi-lbl { font-size: 9px; font-weight: 700; color: #0f172a; margin-top: 2px; }
  .kpi-sub { font-size: 8px; color: #475569; margin-top: 1px; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .three-col { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .four-col { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .card {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 10px 12px;
    background: #ffffff;
  }
  .card-soft { background: #f8fafc; }
  .card-cyan { background: #ecfeff; border-color: #67e8f9; }
  .card-emerald { background: #ecfdf5; border-color: #6ee7b7; }
  .card-amber { background: #fffbeb; border-color: #fcd34d; }
  .card-title { font-size: 11px; font-weight: 800; color: #0f172a; margin-bottom: 3px; }
  .card-text { font-size: 9.2px; line-height: 1.42; color: #334155; }
  .card-th { font-size: 8.8px; line-height: 1.42; color: #0f766e; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 8.6px; }
  th {
    background: #0f172a;
    color: #ffffff;
    text-align: left;
    padding: 6px 8px;
    font-weight: 700;
  }
  td {
    border-bottom: 1px solid #e2e8f0;
    padding: 6px 8px;
    vertical-align: top;
    line-height: 1.35;
  }
  tr:nth-child(even) td { background: #f8fafc; }
  .mosaic-card {
    border: 1px solid #cbd5e1;
    border-radius: 9px;
    overflow: hidden;
    background: #f8fafc;
  }
  .mosaic-card img { width: 100%; height: 76px; object-fit: cover; display: block; }
  .mosaic-cap { padding: 5px 7px; }
  .mosaic-tag { font-size: 7.5px; font-weight: 800; color: #0284c7; text-transform: uppercase; }
  .mosaic-title { font-size: 9px; font-weight: 800; color: #0f172a; }
  .mosaic-sub { font-size: 7.5px; color: #475569; }
  .step-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .step-box {
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 8px 10px;
    background: #f8fafc;
  }
  .step-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; }
  .step-num-badge { font-size: 8.5px; font-weight: 800; color: #0284c7; text-transform: uppercase; }
  .step-pill { font-size: 7.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px; background: #e0f2fe; color: #0369a1; }
  .step-title { font-size: 10px; font-weight: 800; color: #0f172a; margin-bottom: 2px; }
  .step-desc { font-size: 8.3px; line-height: 1.38; color: #334155; }
  .step-th { font-size: 8px; line-height: 1.35; color: #0f766e; margin-top: 2px; }
  .dark-cta {
    background: linear-gradient(135deg, #0b132b 0%, #102a43 100%);
    color: #ffffff;
    border-radius: 12px;
    padding: 13px 16px;
  }
  .link-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
  .link-box {
    border: 1px solid rgba(103,232,249,0.3);
    background: rgba(255,255,255,0.06);
    border-radius: 8px;
    padding: 7px 9px;
  }
  .link-box strong { font-size: 9px; color: #ffffff; display: block; }
  .link-box span { font-size: 7.8px; color: #cbd5e1; display: block; margin-top: 1px; }
  .link-box code { font-size: 8.5px; color: #67e8f9; font-weight: 700; display: block; margin-top: 3px; }
  .footer {
    border-top: 1px solid #e2e8f0;
    padding: 8px 34px 12px;
    display: flex;
    justify-content: space-between;
    font-size: 8.2px;
    color: #64748b;
  }
</style>
</head>
<body>

<!-- PAGE 1: EXECUTIVE OVERVIEW + PROPORTIONAL EVERYDAY ACCESSIBILITY -->
<div class="page">
  <div>
    <div class="hero-header">
      <div class="top-row">
        <div class="logo"><span class="dot"></span> SceneFlow Studio</div>
        <div class="tag-pill">Real Estate Agent Control Group · Updated Bilingual Guide (EN / ไทย)</div>
      </div>
      <div class="hero-h1">SceneFlow Studio &amp; SceneFlow Immersive Tour™</div>
      <div class="hero-th">แพลตฟอร์มผลิตวิดีโอและทัวร์อสังหาริมทรัพย์อัจฉริยะด้วย AI — คุ้มค่าตั้งแต่คอนโด 2 ห้องนอนจนถึงบ้านหรู</div>
      <div class="hero-cols">
        <div>
          <strong>Platform, Motion Workflow &amp; Optional Tour Guide</strong>
          How SceneFlow transforms everyday listing photos into flagship Motion Video Masters, lower-cost Automated 4K Masters, and optional interactive SceneFlow Immersive Tours™ — with proportional cost by spaces.
        </div>
        <div>
          <strong>คู่มือภาพรวมแพลตฟอร์ม วิดีโอ และทัวร์เสมือนจริง</strong>
          เปลี่ยนภาพถ่ายบ้านหรือคอนโดจริงให้เป็นวิดีโอ Motion Master, วิดีโอ 4K อัตโนมัติ และทัวร์โต้ตอบ SceneFlow Immersive Tour™ โดยต้นทุนแปรผันตรงตามจำนวนพื้นที่จริง
        </div>
      </div>
    </div>

    <div class="body-pad">
      <div class="hero-photo">
        <img src="${heroImg}" alt="742 Oceanfront Terrace Demo" />
        <div class="hero-photo-cap">
          <div>
            <div style="font-size:8.5px;font-weight:800;color:#67e8f9;text-transform:uppercase;">Live Interactive Demo · ตัวอย่างทัวร์จริงเปิดชมได้ทันที (0 Credits)</div>
            <div style="font-size:12px;font-weight:800;margin-top:2px;">Full-Range Estate Demo + Proportional Scope for Everyday Condos &amp; Homes</div>
          </div>
          <div class="tag-pill">sceneflowai.studio/tour/demo</div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-val">10 → 60 Min</div>
          <div class="kpi-lbl">Proportional Scope</div>
          <div class="kpi-sub">คอนโด 2 ห้องนอน ~10 นาที ถึงบ้านหรู 60 นาที</div>
        </div>
        <div class="kpi">
          <div class="kpi-val">Motion + 4K</div>
          <div class="kpi-lbl">Target &amp; Fast Review</div>
          <div class="kpi-sub">ตรวจภาพ 4K ก่อนผลิต Motion หรือส่ง 4K เลย</div>
        </div>
        <div class="kpi">
          <div class="kpi-val">Optional Tour™</div>
          <div class="kpi-lbl">Beyond Promo Videos</div>
          <div class="kpi-sub">ทัวร์โต้ตอบ 360° เสริมจากวิดีโอหลัก</div>
        </div>
        <div class="kpi">
          <div class="kpi-val">0 cr Playback</div>
          <div class="kpi-lbl">Unlimited Buyers</div>
          <div class="kpi-sub">ผู้ซื้อเข้าชมกี่หมื่นคนก็ไม่เสียเครดิตเพิ่ม</div>
        </div>
      </div>

      <div class="card card-emerald">
        <div class="card-title">Built for Everyday Listings — Not Exclusive to $8M Malibu Estates · ไม่ใช่แค่สำหรับบ้านหรู 8 ล้านดอลลาร์</div>
        <div class="two-col" style="margin-top:4px;">
          <div class="card-text">
            Even though our showcase features an $8.45M Malibu home to demonstrate full range, SceneFlow’s automation scales <strong>directly and proportionately with the number of spaces</strong> (e.g., 10 min vs. 60 min). A <strong>2-bedroom condo</strong> showcasing living space, bedroom, building amenities (pool/gym/concierge), and walkable neighborhood costs a fraction of a full estate — helping sellers close faster at an accessible price.
          </div>
          <div class="card-th" style="margin-top:0;">
            แม้ตัวอย่างของเราจะเป็นคฤหาสน์ริมทะเลเพื่อแสดงศักยภาพสูงสุด แต่ต้นทุนการผลิตของ SceneFlow <strong>แปรผันตรงตามจำนวนพื้นที่และระยะเวลา</strong> (เช่น 10–15 นาที เทียบกับ 60 นาที) คอนโด 2 ห้องนอนที่นำเสนอห้องหลัก ส่วนกลางคอนโด (สระว่ายน้ำ/ฟิตเนส) และทำเลใกล้เคียง จึงมีต้นทุนที่เข้าถึงได้สำหรับทรัพย์ทั่วไปและช่วยปิดการขายได้เร็วขึ้น
          </div>
        </div>
      </div>

      <div class="two-col">
        <div class="card card-soft">
          <div class="card-title">ENGLISH · WHY AGENTS &amp; SELLERS ADOPT IT</div>
          <div class="card-text">
            Traditional listing crews cost $1,500–$5,000+ and take weeks, while 360° fisheye scans distort rooms and cannot show remodel potential. SceneFlow delivers a complete suite from real photos: <strong>Promotional Reels</strong>, a <strong>Master Property Video</strong> (Motion target or automated 4K fallback), and an optional <strong>SceneFlow Immersive Tour™</strong> in EN, Thai, Japanese, Spanish &amp; 70+ languages.
          </div>
        </div>
        <div class="card card-cyan">
          <div class="card-title">ภาษาไทย · ทำไมตัวแทนและเจ้าของทรัพย์จึงเลือกใช้</div>
          <div class="card-th" style="margin-top:0;color:#0f172a;">
            การจ้างทีมถ่ายทำแบบเดิมมีค่าใช้จ่าย 50,000–175,000+ บาท ส่วนกล้องสแกน 360° มักบิดเบี้ยวและจำลองการรีโนเวทไม่ได้ SceneFlow ช่วยผลิตครบชุดจากภาพจริง ทั้ง <strong>คลิปโปรโมตโซเชียล</strong>, <strong>วิดีโอมาสเตอร์</strong> และส่วนเสริม <strong>SceneFlow Immersive Tour™</strong> พร้อมเสียงบรรยายกว่า 70 ภาษา
          </div>
        </div>
      </div>

      <div class="card card-amber">
        <div class="two-col">
          <div class="card-text"><strong>Control Group Goal (Zero-Credit Mode):</strong> Review our new 4K Narrated Workflow Presentation (<code style="color:#b45309;font-weight:700;">/property-tours/workflow</code>) and Live Demo (<code style="color:#b45309;font-weight:700;">/tour/demo</code>) to give candid feedback on condo-to-estate pricing &amp; tour customization.</div>
          <div class="card-th" style="margin-top:0;color:#78350f;"><strong>เป้าหมายกลุ่มทดลอง:</strong> ชมพรีเซนเทชัน 4K และทัวร์ตัวอย่างจริงโดยไม่เสียเครดิต เพื่อประเมินความคุ้มค่าสำหรับคอนโด–บ้านเดี่ยว และเครื่องมือปรับแต่งทัวร์ก่อนเปิดตัวจริง</div>
        </div>
      </div>
    </div>
  </div>
  <div class="footer"><span>SceneFlow Studio · Real Estate Agent Control Group Guide (EN / ไทย)</span><span>https://sceneflowai.studio · Page 1 of 6</span></div>
</div>

<!-- PAGE 2: PROPORTIONAL SPACE SCALING + TWO-TRACK CREDIT MODEL -->
<div class="page">
  <div>
    <div class="page-bar">
      <div class="logo"><span class="dot"></span> SceneFlow Studio</div>
      <div class="page-bar-right">Proportional Property Scaling &amp; Two-Track Credit Model</div>
    </div>
    <div class="body-pad">
      <div>
        <div class="eyebrow">01 · PROPORTIONAL COST BY SPACES &amp; TWO-TRACK ENGINE</div>
        <div class="section-h2">Cost Scales Directly With Spaces — Condos to Estates</div>
        <div class="section-th">ต้นทุนแปรผันตรงตามจำนวนพื้นที่ — พร้อมระบบเครดิต 2 เส้นทางสำหรับตัวแทนอิสระและสตูดิโอ White-Label</div>
      </div>

      <div class="three-col">
        <div class="card card-emerald">
          <div class="eyebrow" style="color:#059669;">2-BEDROOM CONDO · ~10–15 MIN</div>
          <div class="card-title">3–4 Spaces · Proportional (~20–25% Cost)</div>
          <div class="card-text">Living/kitchen, primary bedroom, <strong>condo building amenities</strong> (pool, gym, rooftop, concierge) &amp; <strong>walkable neighborhood/transit</strong>. Est. ~360–600 cr (Stills+Audio) or ~1,100–1,800 cr (Motion).</div>
          <div class="card-th">คอนโด 2 ห้องนอน (3–4 พื้นที่รวมส่วนกลางและทำเล) ต้นทุนเพียง ~20–25% ของบ้านหรู</div>
        </div>
        <div class="card card-cyan">
          <div class="eyebrow" style="color:#0284c7;">SINGLE-FAMILY HOME · ~25–30 MIN</div>
          <div class="card-title">5–6 Spaces · Proportional (~50% Cost)</div>
          <div class="card-text">Curb appeal, great room, kitchen remodel concept, primary suite, backyard patio, plus <strong>local schools &amp; parks</strong>. Est. ~2,400–4,200 cr with Motion &amp; Staging.</div>
          <div class="card-th">บ้านเดี่ยว 5–6 พื้นที่ รวมสวนหลังบ้าน โรงเรียน และย่านชุมชน ต้นทุน ~50% ของบ้านหรู</div>
        </div>
        <div class="card card-soft">
          <div class="eyebrow" style="color:#b45309;">LUXURY ESTATE · 45–60+ MIN</div>
          <div class="card-title">8–9+ Spaces · Full Architectural Suite</div>
          <div class="card-text">Aerial arrival, full room suite, Before/After remodels, ADU/pool additions, live events &amp; EN/ES/JA/TH Agent Sync (Malibu demo). Est. ~5,500–9,000 cr.</div>
          <div class="card-th">คฤหาสน์หรู 8–9 พื้นที่ ครบทุกฟีเจอร์รีโนเวท ส่วนต่อเติม และเสียง 4 ภาษา</div>
        </div>
      </div>

      <div class="two-col">
        <div class="card card-soft">
          <div class="eyebrow">TRACK 1 · CREATORS &amp; SOLO AGENTS</div>
          <div class="card-title">Direct Self-Serve Production (Usage Credits)</div>
          <div class="card-text">Start with <strong>$9 Explorer</strong> (750 cr), buy credits on demand with <strong>$29 Creator Starter PAYG</strong> (2,000 cr, 12-mo shelf life — fuels 2–3 condo tours), or <strong>$49/mo Creator Studio</strong> (4,500 cr/mo).</div>
          <div class="card-th">ตัวแทนอิสระ: เริ่มที่ $9 (~฿315) หรือเติมตามใช้ $29 (2,000 cr ใช้ได้ 12 เดือน ผลิตทัวร์คอนโดได้ 2–3 งาน)</div>
        </div>
        <div class="card card-emerald">
          <div class="eyebrow" style="color:#059669;">TRACK 2 · WHITE-LABEL VIDEO STUDIOS (VSPS)</div>
          <div class="card-title">High-Margin White-Label Real Estate Business</div>
          <div class="card-text">For brokerages &amp; VSPs retailing under their own brand &amp; domain with <strong>0% SceneFlow rev share</strong>. Includes client intake/photo portals, PM seats &amp; $250 Bulk Packs ($0.0100/cr).</div>
          <div class="card-th">โบรกเกอร์ / สตูดิโอ White-Label: ขายใต้แบรนด์และโดเมนตัวเอง ไม่หักส่วนแบ่งรายได้ (0% Rev Share)</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Tier / แพ็กเกจ</th>
            <th>Track</th>
            <th>Price (USD / ~THB)</th>
            <th>Included Credits</th>
            <th>Capabilities &amp; Real Estate Capacity</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>$9 Explorer</strong></td>
            <td>Test Flight</td>
            <td>$9 one-time (~฿315)</td>
            <td>750 cr ($0.0120/cr)</td>
            <td>Full 4-Room studio test drive, Real Estate Blueprint &amp; first voiced preview scene.</td>
          </tr>
          <tr>
            <td><strong>$29 Creator Starter</strong></td>
            <td>Track 1 · Creator</td>
            <td>$29 PAYG (~฿1,015)</td>
            <td>2,000 cr (12-mo life)</td>
            <td>Zero monthly bill · 25 GB Vault · 1 voice clone · ~3–5 Stills+Audio condo tours on demand.</td>
          </tr>
          <tr>
            <td><strong>$49/mo Creator Studio</strong></td>
            <td>Track 1 · Creator</td>
            <td>$49/mo (~฿1,715)</td>
            <td>4,500 cr/mo</td>
            <td>50 GB Vault · 2 voice clones · Regular agent listings &amp; hybrid condo/home motion cuts.</td>
          </tr>
          <tr>
            <td><strong>$149/mo Operator Pro</strong></td>
            <td>Track 2 · VSP</td>
            <td>$149/mo (~฿5,215)</td>
            <td>10,000 cr/mo + bulk</td>
            <td>100% White-Label Portals (25), 150 GB Vault, 3 seats, 0% rev share · ~16 Express or 3–6 Motion tours/mo.</td>
          </tr>
          <tr>
            <td><strong>$599/mo Agency Scale</strong></td>
            <td>Track 2 · VSP</td>
            <td>$599/mo (~฿20,965)</td>
            <td>45,000 cr/mo + bulk</td>
            <td>Custom Domain, Unlimited Portals, 750 GB Vault, 10 PM Seats · high-volume brokerage production.</td>
          </tr>
        </tbody>
      </table>

      <div class="card card-soft">
        <div class="card-title">Sample White-Label Client Offer Ladder (VSPs Set Retail Pricing Independently)</div>
        <div class="three-col" style="margin-top:6px;">
          <div class="card">
            <div style="font-weight:800;color:#0284c7;font-size:12px;">$29 (~฿1,015) · Blueprint Pass</div>
            <div class="card-text">100% credited toward production. Qualifies sellers automatically with zero PM time.</div>
          </div>
          <div class="card">
            <div style="font-weight:800;color:#b45309;font-size:12px;">$149 (~฿5,215) · Automated 4K</div>
            <div class="card-text">4K Visual Review cut delivered as lower-cost final master (minimal PM work, same-day).</div>
          </div>
          <div class="card">
            <div style="font-weight:800;color:#059669;font-size:12px;">$599+ (~฿21k) · Motion + Tour™</div>
            <div class="card-text">Flagship PM-directed Motion Video Master + Promo Reels + optional Immersive Tour™.</div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="footer"><span>SceneFlow Studio · Proportional Scaling &amp; Two-Track Credit Economics</span><span>0% SceneFlow Agency Revenue Share · Page 2 of 6</span></div>
</div>

<!-- PAGE 3: OPTIONAL IMMERSIVE TOUR ADD-ON + BUYER VALUE -->
<div class="page">
  <div>
    <div class="page-bar">
      <div class="logo"><span class="dot"></span> SceneFlow Immersive Tour™</div>
      <div class="page-bar-right">Optional Real Estate Add-On · Buyer Value &amp; Conversion</div>
    </div>
    <div class="body-pad">
      <div>
        <div class="eyebrow">02 · OPTIONAL ADD-ON IN ADDITION TO PROMO &amp; MASTER VIDEOS</div>
        <div class="section-h2">Why Buyers Engage 5× Longer &amp; Close Faster</div>
        <div class="section-th">ส่วนเสริมพิเศษนอกเหนือจากวิดีโอโปรโมตและวิดีโอมาสเตอร์ — ช่วยให้ผู้ซื้อเห็นภาพชีวิตจริงและตัดสินใจเร็วขึ้น</div>
      </div>

      <div class="three-col">
        <div class="card card-soft">
          <div class="card-title">1 · Promotional Social Reels</div>
          <div class="card-text">1–3 min listing trailer &amp; 9:16 vertical reels built for MLS, Instagram, TikTok &amp; YouTube.</div>
        </div>
        <div class="card card-emerald">
          <div class="card-title">2 · Master Property Video</div>
          <div class="card-text">Flagship Motion Video Master (or automated 4K master) telling the full property &amp; neighborhood story.</div>
        </div>
        <div class="card card-cyan">
          <div class="card-title">+ · Optional Immersive Tour™</div>
          <div class="card-text">Unique interactive 360° white-label microsite where buyers explore rooms, remodels &amp; agent audio 24/7.</div>
        </div>
      </div>

      <div class="four-col">
        <div class="mosaic-card">
          <img src="${origImg}" alt="Original As-Is" />
          <div class="mosaic-cap">
            <div class="mosaic-tag">1 · Original (As-Is)</div>
            <div class="mosaic-title">True Property Photo</div>
            <div class="mosaic-sub">1-tap transparency anytime</div>
          </div>
        </div>
        <div class="mosaic-card">
          <img src="${remodelImg}" alt="Before After Remodel" />
          <div class="mosaic-cap">
            <div class="mosaic-tag">2 · AI Redesign</div>
            <div class="mosaic-title">Before / After Slider</div>
            <div class="mosaic-sub">Show remodel equity live</div>
          </div>
        </div>
        <div class="mosaic-card">
          <img src="${eventImg}" alt="Live Events" />
          <div class="mosaic-cap">
            <div class="mosaic-tag">3 · Live Events</div>
            <div class="mosaic-title">Lifestyle Energy</div>
            <div class="mosaic-sub">Gatherings &amp; evening ambiance</div>
          </div>
        </div>
        <div class="mosaic-card">
          <img src="${aduImg}" alt="Additions" />
          <div class="mosaic-cap">
            <div class="mosaic-tag">4 · Additions</div>
            <div class="mosaic-title">+Pool / +ADU / +Bar</div>
            <div class="mosaic-sub">Visualize expansion upside</div>
          </div>
        </div>
      </div>

      <div class="card card-soft">
        <div class="two-col">
          <div>
            <div class="card-title">1. Straight-Wall N/E/S/W Grounding (No Fisheye)</div>
            <div class="card-text">Built from actual smartphone or photographer photos of each room, building amenities (pool, gym, rooftop), and walkable neighborhood — with verified same-angle Before/After compare.</div>
          </div>
          <div class="card-th" style="margin-top:0;"><strong>อ้างอิงภาพถ่ายจริง 4 ทิศ ไม่บิดเบี้ยว:</strong> สร้างจากภาพถ่ายจริงของห้อง ส่วนกลางคอนโด และย่านรอบข้าง พร้อมปุ่มสลับดูภาพสภาพจริง (Original) ได้ทุกวินาที</div>
        </div>
      </div>

      <div class="card card-soft">
        <div class="two-col">
          <div>
            <div class="card-title">2. Collaborative Buyer Sharing &amp; International Reach</div>
            <div class="card-text">Rich WhatsApp, LINE &amp; iMessage preview cards (photo + price + specs), 1-tap Share button, language/room deep-links (<code>?lang=th</code>), and localized currency/area units (USD/ft², THB/ตร.ม., JPY/m², EUR/m²).</div>
          </div>
          <div class="card-th" style="margin-top:0;"><strong>แชร์ง่ายและรองรับผู้ซื้อต่างชาติ:</strong> แชร์ลง LINE/WhatsApp พร้อมภาพพรีวิวและราคา ส่งลิงก์ตรงเข้าภาษาไทย/ญี่ปุ่น/สเปน และแปลงหน่วยราคา–ตารางเมตรให้อัตโนมัติ</div>
        </div>
      </div>

      <div class="card card-cyan" style="display:flex;align-items:center;gap:12px;">
        <img src="${agentImg}" alt="Elena Vance" style="width:52px;height:52px;border-radius:999px;object-fit:cover;border:2px solid #06b6d4;flex-shrink:0;" />
        <div class="two-col" style="flex:1;">
          <div class="card-text"><strong>Zero Camera-Shy Friction for Busy Agents:</strong> Upload one headshot for <em>AI Voice From Photo</em> (1 click) or record 20s to clone your real voice across 70+ languages.</div>
          <div class="card-th" style="margin-top:0;"><strong>ไม่ต้องเสียเวลาตั้งกล้องถ่ายตัวเอง:</strong> ใช้รูปโปรไฟล์สร้างเสียงอัตโนมัติใน 1 คลิก หรืออัดเสียง 20 วินาทีเพื่อโคลนเสียงจริงได้กว่า 70 ภาษา</div>
        </div>
      </div>
    </div>
  </div>
  <div class="footer"><span>SceneFlow Immersive Tour™ · Optional Real Estate Add-On &amp; Buyer Conversion</span><span>Grounded in Actual Listing Photography · Page 3 of 6</span></div>
</div>

<!-- PAGE 4: MOTION VIDEO TARGET OUTPUT VS 4K VISUAL REVIEW / AUTOMATED FALLBACK -->
<div class="page">
  <div>
    <div class="page-bar">
      <div class="logo"><span class="dot"></span> SceneFlow Production Formats</div>
      <div class="page-bar-right">Motion Video Target Output vs. 4K Visual Review &amp; Fallback</div>
    </div>
    <div class="body-pad">
      <div>
        <div class="eyebrow">03 · TWO CLEAR OUTPUT TIERS FOR EVERY LISTING BUDGET</div>
        <div class="section-h2">Flagship Motion Video Master — With 4K Visual Review &amp; Fallback</div>
        <div class="section-th">วิดีโอ Motion Master คือผลงานเป้าหมายหลัก — โดยมี 4K เป็นเครื่องมือตรวจภาพก่อนผลิตจริง และเป็นทางเลือกประหยัดได้ในตัว</div>
      </div>

      <div class="two-col">
        <div class="card card-emerald">
          <div class="eyebrow" style="color:#059669;">FLAGSHIP TARGET OUTPUT · PM-DIRECTED</div>
          <div class="card-title">Motion Video Master + Promo Reels + Optional Tour™</div>
          <div class="card-text">
            Cinema-grade full-motion architectural walkthrough video (16:9), vertical 9:16 social promo reels, smooth gimbal pans, and lifestyle scenes. <strong>PM engages only after</strong> the customer uploads continuity photos, reviews the 4K cut + AR score, and applies iterative Scene Director edits via the AR link.
          </div>
          <div class="card-th"><strong>ผลงานเป้าหมายระดับเรือธง:</strong> วิดีโอเคลื่อนไหว 4K เต็มรูปแบบพร้อมคลิปโปรโมตแนวตั้ง โดย PM เข้ากำกับหลังจากลูกค้าตรวจพรีวิว 4K และปรับแก้ผ่านลิงก์ AR เรียบร้อยแล้ว</div>
        </div>

        <div class="card card-amber">
          <div class="eyebrow" style="color:#b45309;">VISUAL REVIEW TOOL &amp; AUTOMATED FALLBACK ($149)</div>
          <div class="card-title">4K Visual Review Cut → Lower-Cost Automated 4K Master</div>
          <div class="card-text">
            Primarily the fast customer visual review &amp; Audience Resonance™ (AR) approval pass before Motion Video. For lower-budget listings (such as everyday condos), this 4K cut can be <strong>finalized directly as an Automated 4K / Stills+Audio Master</strong> — same-day delivery with minimal PM overhead.
          </div>
          <div class="card-th"><strong>เครื่องมือตรวจภาพ 4K และทางเลือกประหยัด:</strong> ใช้ตรวจภาพและคะแนน AR ก่อนผลิต Motion หรือส่งมอบเป็นมาสเตอร์ 4K อัตโนมัติในวันเดียวได้เลย ช่วยลดต้นทุนและเวลา PM</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Criteria / เกณฑ์เปรียบเทียบ</th>
            <th>Traditional Film Crew</th>
            <th>360° Camera Scan</th>
            <th>Automated 4K / Stills+Audio</th>
            <th>Motion Video Master + Tour™</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Typical Cost</strong></td>
            <td>$1,500–$5,000+<br/>฿50,000–฿175,000+</td>
            <td>$250–$600 + monthly<br/>฿8,500–฿21,000</td>
            <td><strong>~$149 retail</strong> (~$6–$9 cr)<br/>~฿5,200 (minimal PM)</td>
            <td><strong>Proportional by spaces</strong><br/>Condo → Estate (Save 80%+)</td>
          </tr>
          <tr>
            <td><strong>Turnaround</strong></td>
            <td>1–3 weeks</td>
            <td>2–4 days (on-site rig)</td>
            <td><strong>Same Day (2–4 hrs)</strong></td>
            <td><strong>24–48 Hours (PM-directed)</strong></td>
          </tr>
          <tr>
            <td><strong>Virtual Remodel &amp; Staging</strong></td>
            <td>Not included</td>
            <td>Static scan only</td>
            <td><strong>Included</strong> (As-Is / Remodel)</td>
            <td><strong>Included + Motion Flythroughs</strong></td>
          </tr>
          <tr>
            <td><strong>Agent Voice &amp; Languages</strong></td>
            <td>1 language; reshoots</td>
            <td>Silent text pins</td>
            <td><strong>AI / Cloned Voice · 70+ Langs</strong></td>
            <td><strong>AI / Cloned Voice · 70+ Langs</strong></td>
          </tr>
          <tr>
            <td><strong>Deliverables</strong></td>
            <td>1 horizontal video</td>
            <td>Iframe embed only</td>
            <td><strong>4K Master + Optional Tour</strong></td>
            <td><strong>16:9 Master + 9:16 Reels + Tour</strong></td>
          </tr>
        </tbody>
      </table>

      <div class="card card-cyan">
        <div class="two-col">
          <div class="card-text"><strong>Smart Zero-Rework Upgrade Path:</strong> Start any condo or home with the fast 4K Visual Review + AR approval cut on Day 1. Deliver immediately as an Automated 4K Master — or hand the locked Continuity Vault straight to a Studio PM for Motion Video with zero rework.</div>
          <div class="card-th" style="margin-top:0;"><strong>เริ่มเร็ว อัปเกรดได้ทันทีโดยไม่เริ่มใหม่:</strong> เริ่มเปิดตัวทรัพย์ด้วยชุด 4K ตั้งแต่วันแรก หรือส่งต่อ Continuity Vault ที่ล็อกไว้ให้ PM ผลิต Motion Video ต่อได้ทันที</div>
        </div>
      </div>
    </div>
  </div>
  <div class="footer"><span>SceneFlow Studio · Motion Video Target Output vs. 4K Visual Review &amp; Fallback</span><span>Proportional Production Economics · Page 4 of 6</span></div>
</div>

<!-- PAGE 5: COMPLETE 8-STAGE END-TO-END WORKFLOW ($29 PURCHASE -> TOUR CUSTOMIZER -> LIVE TOUR) -->
<div class="page">
  <div>
    <div class="page-bar">
      <div class="logo"><span class="dot"></span> SceneFlow Real Estate Pipeline</div>
      <div class="page-bar-right">Complete 8-Stage Workflow ($29 Purchase → Tour Customizer)</div>
    </div>
    <div class="body-pad">
      <div>
        <div class="eyebrow">04 · END-TO-END WORKFLOW — $29 ENTRY THROUGH SELLER TOUR CUSTOMIZATION</div>
        <div class="section-h2">8-Stage Automated + PM-Directed Real Estate Workflow</div>
        <div class="section-th">ขั้นตอนการทำงานครบวงจร 8 ขั้นตอน — ตั้งแต่ซื้อ Blueprint $29 จนถึงเครื่องมือปรับแต่งทัวร์และเผยแพร่จริง</div>
      </div>

      <div class="step-grid">
        <div class="step-box">
          <div class="step-head"><span class="step-num-badge">Stage 01 · $29 Entry</span><span class="step-pill">100% Credited</span></div>
          <div class="step-title">White-Label Storefront $29 Blueprint Pass</div>
          <div class="step-desc">Seller or agent starts in 3 min under your brand. Instant checkout triggers a private intake link with zero manual sales friction.</div>
          <div class="step-th">ลูกค้าเริ่มต้นเพียง $29 ผ่านหน้าร้านแบรนด์คุณ หักเป็นส่วนลดเต็มจำนวนได้ทันที</div>
        </div>
        <div class="step-box">
          <div class="step-head"><span class="step-num-badge">Stage 02 · ~5 Min Intake</span><span class="step-pill">1-Click Template</span></div>
          <div class="step-title">Room Outline, Condo Amenities &amp; Neighborhood</div>
          <div class="step-desc">Paste existing MLS copy covering rooms, condo amenities (pool/gym/concierge), transit &amp; schools; AI clarifies missing selling hooks.</div>
          <div class="step-th">วางข้อมูลห้อง ส่วนกลางคอนโด และทำเลใกล้เคียง AI ช่วยถามเจาะจุดขายให้ครบ</div>
        </div>
        <div class="step-box">
          <div class="step-head"><span class="step-num-badge">Stage 03 · Blueprint + AR™</span><span class="step-pill">Pre-Approval</span></div>
          <div class="step-title">Optimized Real Estate Blueprint &amp; AR™ Score</div>
          <div class="step-desc">Upgrades room narratives, recommends As-Is/Remodel/Event filters, maps N/E/S/W slots &amp; scores buyer appeal before render spend.</div>
          <div class="step-th">ปรับคำบรรยายขายพร้อมคะแนน Real Estate AR™ ปรับแก้ได้จนพอใจก่อนสร้างภาพ</div>
        </div>
        <div class="step-box">
          <div class="step-head"><span class="step-num-badge">Stage 04 · Continuity Portal</span><span class="step-pill">Photos + Voice</span></div>
          <div class="step-title">Upload Real N/E/S/W Photos &amp; Pick Agent Voice</div>
          <div class="step-desc">Drop smartphone or pro shots of walls, amenities &amp; neighborhood; pick 1-click Photo-Matched AI Voice or 20s Cloned Voice.</div>
          <div class="step-th">อัปโหลดภาพถ่ายจริง 4 ทิศและเลือกสร้างเสียงจากรูปโปรไฟล์หรือโคลนเสียงจริง</div>
        </div>
        <div class="step-box" style="border-color:#f59e0b;background:#fffbeb;">
          <div class="step-head"><span class="step-num-badge" style="color:#b45309;">Stage 05 · 4K Visual Review</span><span class="step-pill" style="background:#fef3c7;color:#92400e;">AR Link + Fallback</span></div>
          <div class="step-title">Auto 4K Review + Iterative Scene Director via AR</div>
          <div class="step-desc">Auto-builds playable 4K review cut + AR score link. Customer iterates directly via AR link — or delivers 4K as lower-cost $149 final master!</div>
          <div class="step-th">ตรวจภาพ 4K + ปรับแก้ฉากผ่านลิงก์ AR หรือเลือกส่งมอบ 4K อัตโนมัติราคาประหยัดได้ทันที</div>
        </div>
        <div class="step-box" style="border-color:#10b981;background:#ecfdf5;">
          <div class="step-head"><span class="step-num-badge" style="color:#047857;">Stage 06 · Flagship Motion</span><span class="step-pill" style="background:#d1fae5;color:#065f46;">PM-Directed</span></div>
          <div class="step-title">PM Delivers Motion Video Master + Social Reels</div>
          <div class="step-desc">PM engages after continuity &amp; 4K AR lock to direct smooth Motion Video Master (16:9) + 9:16 vertical social promo reels with zero rework.</div>
          <div class="step-th">PM กำกับผลิตวิดีโอ Motion Master 16:9 และคลิปโปรโมตแนวตั้ง 9:16 โดยไม่ต้องแก้ซ้ำ</div>
        </div>
        <div class="step-box" style="border-color:#06b6d4;background:#ecfeff;">
          <div class="step-head"><span class="step-num-badge" style="color:#0e7490;">Stage 07 · Tour Customizer</span><span class="step-pill" style="background:#cffafe;color:#155e75;">/property-tours</span></div>
          <div class="step-title">End-of-Production Seller Tour Customization</div>
          <div class="step-desc">Customize optional SceneFlow Immersive Tour™: brokerage logo, brand color, WhatsApp/LINE, Stills vs Motion mode &amp; iframe embed code.</div>
          <div class="step-th">ปรับแต่งแบรนด์ โลโก้ สี ช่องทางติดต่อ LINE/WhatsApp และโค้ดฝังเว็บได้เอง</div>
        </div>
        <div class="step-box">
          <div class="step-head"><span class="step-num-badge">Stage 08 · Live Everywhere</span><span class="step-pill">0 cr Playback</span></div>
          <div class="step-title">Publish White-Label Tour + Convert Global Buyers</div>
          <div class="step-desc">Share branded <code>/tour/[slug]</code> with rich OG previews across MLS, LINE, WhatsApp &amp; QR signs — 24/7 multilingual touring at 0 cr playback.</div>
          <div class="step-th">เผยแพร่ลิงก์ทัวร์พร้อมพรีวิวสวยคมลง LINE/WhatsApp และ QR ป้ายหน้าบ้าน ฟรี 0 เครดิต</div>
        </div>
      </div>
    </div>
  </div>
  <div class="footer"><span>SceneFlow Real Estate Pipeline · $29 Purchase → Intake → Blueprint → Continuity → 4K AR → Motion → Customizer → Live</span><span>Page 5 of 6</span></div>
</div>

<!-- PAGE 6: CONTROL GROUP EVALUATION & ZERO-SPEND INTERACTIVE LINKS -->
<div class="page">
  <div>
    <div class="page-bar">
      <div class="logo"><span class="dot"></span> Control Group Evaluation Kit</div>
      <div class="page-bar-right">Zero-Spend Interactive Demos &amp; Agent Feedback Focus</div>
    </div>
    <div class="body-pad">
      <div>
        <div class="eyebrow">05 · REAL ESTATE AGENT CONTROL GROUP QUICK-START</div>
        <div class="section-h2">Evaluate the Complete Workflow Today — Zero Credits Needed</div>
        <div class="section-th">ทดลองชมขั้นตอนการผลิต 4K และทัวร์ตัวอย่างจริงได้ทันทีโดยไม่ต้องสมัครสมาชิกหรือเสียเครดิต</div>
      </div>

      <div class="three-col">
        <div class="card card-soft">
          <div class="eyebrow">STEP 1 · WATCH 4K DECK</div>
          <div class="card-title">8-Slide 4K Workflow Presentation</div>
          <div class="card-text">Step through the full $29 → Tour Customizer process in EN, ES, JA, or Thai at <code>/property-tours/workflow</code>.</div>
          <div class="card-th">ชมสไลด์ 4K ครบทั้ง 8 ขั้นตอนรองรับ 4 ภาษา</div>
        </div>
        <div class="card card-soft">
          <div class="eyebrow">STEP 2 · TEST BUYER UX</div>
          <div class="card-title">Experience /tour/demo on Phone</div>
          <div class="card-text">Try Auto-Play, 360° arrows, Before/After Compare, Feature Deep-Dives, Thai/EN switching &amp; 1-tap Share.</div>
          <div class="card-th">ลองใช้งานฝั่งผู้ซื้อจริงบนมือถือหรือคอมพิวเตอร์</div>
        </div>
        <div class="card card-soft">
          <div class="eyebrow">STEP 3 · REBRAND LIVE</div>
          <div class="card-title">Try the Tour Customizer</div>
          <div class="card-text">Open <code>/property-tours</code> to toggle Stills+Audio vs. Motion, enter your brokerage name/color &amp; inspect embed code.</div>
          <div class="card-th">ลองใส่ชื่อแบรนด์ สี และดูโค้ดฝังเว็บไซต์จริง</div>
        </div>
      </div>

      <div class="two-col">
        <div class="card card-cyan">
          <div class="eyebrow">CONTROL GROUP FEEDBACK FOCUS (ENGLISH)</div>
          <div class="card-title">4 Questions We Want Your Candid Input On</div>
          <div class="card-text">
            • <strong>Everyday Property Fit:</strong> Would you deploy a compact 10–15 min tour on a 2-bedroom condo (rooms + amenities + neighborhood)?<br/>
            • <strong>Buyer Conversion:</strong> Which feature (Before/After Compare, Live Events, Additions, Multilingual Audio) drives the strongest showing intent?<br/>
            • <strong>Format Mix:</strong> Where would you choose Automated 4K ($149) vs. Flagship Motion Video + Optional Immersive Tour™?<br/>
            • <strong>Tour Customizer:</strong> Is the end-of-production branding &amp; embed workflow intuitive for your team or sellers?
          </div>
        </div>
        <div class="card card-emerald">
          <div class="eyebrow" style="color:#059669;">ประเด็นความคิดเห็นจากกลุ่มตัวแทน (ภาษาไทย)</div>
          <div class="card-title">4 คำถามสำคัญสำหรับการประเมินกลุ่มทดลอง</div>
          <div class="card-th" style="margin-top:0;color:#0f172a;">
            • <strong>ทรัพย์ทั่วไป/คอนโด:</strong> คุณสนใจใช้ทัวร์ขนาดกระชับ 10–15 นาทีกับคอนโด 2 ห้องนอน (ห้อง + ส่วนกลาง + ทำเล) หรือไม่?<br/>
            • <strong>คุณค่าต่อผู้ซื้อ:</strong> ฟีเจอร์ใดช่วยกระตุ้นให้ผู้ซื้อนัดชมบ้านจริงได้มากที่สุด?<br/>
            • <strong>การเลือกรูปแบบ:</strong> ทรัพย์กลุ่มใดควรใช้ 4K อัตโนมัติ ($149) และกลุ่มใดควรใช้ Motion Video + Immersive Tour™?<br/>
            • <strong>เครื่องมือปรับแต่งทัวร์:</strong> ขั้นตอนปรับแบรนด์และคัดลอกโค้ดฝังเว็บใช้งานสะดวกพอสำหรับทีมขายหรือไม่?
          </div>
        </div>
      </div>

      <div class="card card-amber">
        <div class="card-title">AI Visualization &amp; Property Accuracy Commitment · ข้อกำหนดด้านความโปร่งใสของภาพอสังหาฯ</div>
        <div class="two-col">
          <div class="card-text">SceneFlow Immersive Tour™ visualizations are grounded strictly in real listing photographs and dimensions. Every tour labels virtual staging clearly and provides 1-tap <strong>Original (As-Is)</strong> and verified same-angle <strong>Compare Original</strong> toggles.</div>
          <div class="card-th" style="margin-top:0;color:#78350f;">ทุกภาพจำลองอ้างอิงจากภาพถ่ายจริงและโครงสร้างอาคาร พร้อมป้ายแจ้งเตือนชัดเจนและปุ่มสลับดูภาพสภาพจริง (Original) ได้ทุกเมื่อ</div>
        </div>
      </div>

      <div class="dark-cta">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:8.5px;font-weight:800;letter-spacing:0.1em;color:#67e8f9;text-transform:uppercase;">Experience It Live · No Login Required · 0 Generation Credits</div>
            <div style="font-size:13px;font-weight:800;margin-top:2px;">4 Live Evaluation Links for Your Real Estate Agent Control Group</div>
          </div>
          <div class="tag-pill">EN · ES · JA · ไทย</div>
        </div>
        <div class="link-grid">
          <div class="link-box">
            <strong>1. 4K Real Estate Workflow Presentation (NEW)</strong>
            <span>8-slide 4K presenter deck from $29 Blueprint → Tour Customizer</span>
            <code>sceneflowai.studio/property-tours/workflow</code>
          </div>
          <div class="link-box">
            <strong>2. Standalone Buyer Tour Demo</strong>
            <span>Full white-label buyer player with OG Share &amp; EN/ES/JA/TH</span>
            <code>sceneflowai.studio/tour/demo</code>
          </div>
          <div class="link-box">
            <strong>3. End-of-Production Tour Customizer</strong>
            <span>Live branding, Stills vs Motion toggle &amp; iframe embed code</span>
            <code>sceneflowai.studio/property-tours</code>
          </div>
          <div class="link-box">
            <strong>4. Sample White-Label Client Storefront</strong>
            <span>Motion Video target output + $29/$149 automated checkout demo</span>
            <code>sceneflowai.studio/showcase</code>
          </div>
        </div>
      </div>
    </div>
  </div>
  <div class="footer"><span>SceneFlow Studio · Automated Long-Form AI Video Production &amp; SceneFlow Immersive Tour™</span><span>https://sceneflowai.studio · Page 6 of 6</span></div>
</div>

</body>
</html>`
}

function buildStudioScriptsMarkdown(): string {
  const lines: string[] = [
    '# SceneFlow 4K Real Estate Production Workflow Presentation — Studio Presenter Scripts (EN · ES · JA · TH)',
    '',
    'Use this script pack to record or generate studio-quality presenter audio for **`/property-tours/workflow`** (8 true 4K slides covering **$29 Blueprint Pass → Guided Intake → Real Estate AR™ → Continuity Portal → 4K Visual Review / Automated Fallback → PM Motion Video Master → End-of-Production Tour Customizer → Live White-Label Tour & Proportional Condo-to-Estate Scaling**).',
    '',
    '## Drop-In Publishing Workflow ($0 GCP / Zero Code Changes)',
    '',
    '1. Save your recorded `.mp3` or `.wav` files into **`public/media/property-tours/demo/`** using the exact filenames below (`workflow-slide-01-en.mp3` .. `workflow-slide-08-th.mp3` — `.wav` files are auto-converted to 128 kbps `.mp3`).',
    '2. Run **`npm run tour:publish-local`** (or tell Antigravity **"Publish now"**).',
    '3. Every uploaded track automatically registers in `src/lib/propertyTours/demoMediaUrls.ts` and activates immediately inside `https://sceneflowai.studio/property-tours/workflow` — switching that slide from **Silent Captions Mode** to **Studio Presenter Audio Mode**.',
    '',
    '---',
    '',
  ]

  for (const slide of WORKFLOW_PRESENTATION_SLIDES) {
    lines.push(`## Slide 0${slide.stepNumber} — ${slide.locales.en.title}`)
    lines.push(`- **Stage:** ${slide.locales.en.stageTag}`)
    lines.push(`- **4K Slide Visual:** \`${slide.image4kUrl}\` (3840×2160)`)
    lines.push(`- **Target Duration:** ~${slide.defaultDurationSec}s`)
    lines.push('')
    for (const lang of ['en', 'es', 'ja', 'th'] as const) {
      const langName =
        lang === 'en'
          ? 'English (EN)'
          : lang === 'es'
            ? 'Spanish (ES)'
            : lang === 'ja'
              ? 'Japanese (JA)'
              : 'Thai (ภาษาไทย · TH)'
      const filename = getWorkflowSlideAudioFilename(slide.stepNumber, lang)
      lines.push(`### ${langName} — \`${filename}\``)
      lines.push(`> ${slide.locales[lang].script}`)
      lines.push('')
    }
    lines.push('---')
    lines.push('')
  }

  return lines.join('\n')
}

async function main() {
  if (!fs.existsSync(CHROME_BIN)) {
    throw new Error(`Google Chrome not found at ${CHROME_BIN}`)
  }
  fs.mkdirSync(OUT_SLIDES_DIR, { recursive: true })
  fs.mkdirSync(path.dirname(OUT_PDF_PUBLIC), { recursive: true })

  const tmpDir = fs.mkdtempSync(path.join('/tmp', 'sf-re-workflow-'))
  const chromeProfileDir = path.join(tmpDir, 'chrome-profile')
  fs.mkdirSync(chromeProfileDir, { recursive: true })
  try {
    console.log('======================================================================')
    console.log(' SceneFlow 4K Real Estate Workflow Kit Builder ($0 AI / $0 GCP Spend)')
    console.log('======================================================================')

    const currencySlidesOnly = process.argv.includes('--currency-slides')
    const renderOneSlide = async (stepNumber: number, lang: PropertyLanguageCode) => {
      const padded = String(stepNumber).padStart(2, '0')
      const suffix = lang === 'en' ? '' : `-${lang}`
      const htmlPath = path.join(tmpDir, `slide-${padded}${suffix}.html`)
      const pngPath = path.join(tmpDir, `slide-${padded}${suffix}.png`)
      const webpPath = path.join(OUT_SLIDES_DIR, `slide-${padded}-4k${suffix}.webp`)

      fs.writeFileSync(htmlPath, build4kSlideHtml(stepNumber, lang), 'utf8')
      execFileSync(
        CHROME_BIN,
        [
          '--headless=new',
          `--user-data-dir=${chromeProfileDir}`,
          '--disable-gpu',
          '--no-sandbox',
          '--hide-scrollbars',
          '--force-device-scale-factor=1',
          '--window-size=3840,2160',
          `--screenshot=${pngPath}`,
          `file://${htmlPath}`,
        ],
        { stdio: 'pipe' }
      )

      await sharp(pngPath).webp({ quality: 86, effort: 4 }).toFile(webpPath)
      const meta = await sharp(webpPath).metadata()
      const kb = Math.round(fs.statSync(webpPath).size / 1024)
      console.log(`  ✓ Rendered 4K slide-${padded}-4k${suffix}.webp (${meta.width}x${meta.height}, ${kb} KB)`)
    }

    // 1. Render base 4K (3840x2160) WebP slides + localized-currency variants for slides with prices (01 & 05)
    if (!currencySlidesOnly) {
      for (const slide of WORKFLOW_PRESENTATION_SLIDES) {
        await renderOneSlide(slide.stepNumber, 'en')
      }
    }
    for (const stepNum of CURRENCY_LOCALIZED_SLIDE_STEPS) {
      for (const lang of ['es', 'ja', 'th'] as const) {
        await renderOneSlide(stepNum, lang)
      }
    }

    if (process.argv.includes('--slides-only')) {
      return
    }
    if (currencySlidesOnly) {
      fs.writeFileSync(OUT_SCRIPTS_MD, buildStudioScriptsMarkdown(), 'utf8')
      console.log(`  ✓ Re-exported 32 localized-currency presenter scripts -> docs/REAL_ESTATE_WORKFLOW_PRESENTATION_SCRIPTS.md`)
      return
    }

    // 2. Render updated 6-page Bilingual EN/TH PDF
    const pdfHtmlPath = path.join(tmpDir, 'guide.html')
    fs.writeFileSync(pdfHtmlPath, buildUpdatedBilingualPdfHtml(), 'utf8')
    execFileSync(
      CHROME_BIN,
      [
        '--headless=new',
        `--user-data-dir=${chromeProfileDir}`,
        '--disable-gpu',
        '--no-sandbox',
        '--print-to-pdf-no-header',
        `--print-to-pdf=${OUT_PDF_DOCS}`,
        `file://${pdfHtmlPath}`,
      ],
      { stdio: 'pipe' }
    )
    fs.copyFileSync(OUT_PDF_DOCS, OUT_PDF_PUBLIC)
    const pdfMb = (fs.statSync(OUT_PDF_DOCS).size / (1024 * 1024)).toFixed(2)
    console.log(`\n  ✓ Updated PDF: docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf (${pdfMb} MB)`)
    console.log(`  ✓ Synced PDF:  public/docs/SceneFlow-Immersive-Tour-Real-Estate-Guide-EN-TH.pdf`)

    // 3. Export 4-language studio presenter script pack
    fs.writeFileSync(OUT_SCRIPTS_MD, buildStudioScriptsMarkdown(), 'utf8')
    console.log(`  ✓ Exported 32 presenter scripts -> docs/REAL_ESTATE_WORKFLOW_PRESENTATION_SCRIPTS.md`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('[build-realestate-workflow-kit] Error:', err)
  process.exit(1)
})

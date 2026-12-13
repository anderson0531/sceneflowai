#!/usr/bin/env node
/**
 * Phase 2 Interactive Studio Atlas — 2560×1440 (2× QHD) Dark-Mode Studio Captures
 *
 * Renders the 14 operational sub-screens in `public/landing/walkthrough/` as crisp
 * 2560×1440 WebP assets using real SceneFlow sandbox & property-tour photography,
 * matching the exact pixel regions mapped in `src/config/walkthrough/screensCore.ts`
 * and `src/config/walkthrough/screensProduction.ts`.
 *
 * Usage: node scripts/generate-walkthrough-phase2-screenshots.mjs
 */

import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const OUT_DIR = join(ROOT, 'public', 'landing', 'walkthrough')
const SANDBOX_DIR = join(ROOT, 'public', 'images', 'sandbox', 'glass-ledger')
const PROP_DIR = join(ROOT, 'public', 'images', 'property-tours', 'demo')

const W = 2560
const H = 1440

function loadDataUri(absPath, mime = 'image/jpeg') {
  const buf = readFileSync(absPath)
  return `data:${mime};base64,${buf.toString('base64')}`
}

const IMG = {
  billboard: loadDataUri(join(SANDBOX_DIR, 'hero-billboard.jpg')),
  elara: loadDataUri(join(SANDBOX_DIR, 'char-elara.jpg')),
  marcus: loadDataUri(join(SANDBOX_DIR, 'char-marcus.jpg')),
  aris: loadDataUri(join(SANDBOX_DIR, 'char-aris.jpg')),
  vault: loadDataUri(join(SANDBOX_DIR, 'loc-archive-vault.jpg')),
  deck: loadDataUri(join(SANDBOX_DIR, 'loc-observation-deck.jpg')),
  key: loadDataUri(join(SANDBOX_DIR, 'prop-chrono-key.jpg')),
  ledger: loadDataUri(join(SANDBOX_DIR, 'prop-glass-ledger.jpg')),
  twoshot: loadDataUri(join(SANDBOX_DIR, 's1-b2-twoshot-table.jpg')),
  sprint: loadDataUri(join(SANDBOX_DIR, 's3-b1-corridor-sprint.jpg')),
  propN: loadDataUri(join(PROP_DIR, 'great-room-n-coastal.jpg')),
  propE: loadDataUri(join(PROP_DIR, 'great-room-e-coastal.jpg')),
  propS: loadDataUri(join(PROP_DIR, 'great-room-s-coastal.jpg')),
  propW: loadDataUri(join(PROP_DIR, 'great-room-w-coastal.jpg')),
  propKitchen: loadDataUri(join(PROP_DIR, 'kitchen-n-remodel.jpg')),
  propPool: loadDataUri(join(PROP_DIR, 'pool-n-twilight.jpg')),
  propAgent: loadDataUri(join(PROP_DIR, 'agent-elena-presenter.jpg')),
}

function esc(text) {
  return String(text)
    .replace(/&(?!(?:amp|lt|gt|quot|apos);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Shared dark-mode SceneFlow Studio application shell (2560×1440)
 * Top bar: y=0..112 (0%..7.8%)
 * Optional left nav rail: x=0..300
 */
function studioShell({
  routeLabel,
  activeNav,
  workspaceLabel = 'Harbor Studio · Owner',
  creditsLabel = '14,820 cr',
  bodySvg,
}) {
  const navItems = [
    'Dashboard',
    'Projects',
    'Series Room',
    'Start Project',
    'Producer & Team',
    'Studio Academy',
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Helvetica, Arial, sans-serif">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#020617"/>
      <stop offset="60%" stop-color="#0a1122"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
    <linearGradient id="cyanGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#06b6d4"/>
      <stop offset="100%" stop-color="#4f46e5"/>
    </linearGradient>
    <linearGradient id="emeraldGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#06b6d4"/>
    </linearGradient>
    <linearGradient id="violetGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <linearGradient id="amberGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#ea580c"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>

  <!-- Top Global Header (y=0..104) -->
  <rect x="0" y="0" width="${W}" height="104" fill="#090f1f"/>
  <line x1="0" y1="104" x2="${W}" y2="104" stroke="#1e293b" stroke-width="2"/>

  <!-- Brand + Workspace Switcher -->
  <rect x="34" y="26" width="52" height="52" rx="14" fill="url(#cyanGrad)"/>
  <text x="60" y="61" fill="#ffffff" font-size="26" font-weight="900" text-anchor="middle">SF</text>
  <text x="104" y="54" fill="#f8fafc" font-size="24" font-weight="800">SceneFlow Studio</text>
  <text x="104" y="79" fill="#64748b" font-size="15" font-weight="600">${esc(routeLabel)}</text>

  <rect x="520" y="26" width="336" height="52" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
  <circle cx="550" cy="52" r="8" fill="#10b981"/>
  <text x="570" y="59" fill="#e2e8f0" font-size="19" font-weight="600">${esc(workspaceLabel)} ▾</text>

  <!-- Right Header Controls: Credits, Locale, Help, Settings -->
  <rect x="1870" y="26" width="194" height="52" rx="26" fill="#052e2b" stroke="#10b981" stroke-width="2"/>
  <text x="1967" y="59" fill="#6ee7b7" font-size="20" font-weight="700" text-anchor="middle">${esc(creditsLabel)}</text>

  <rect x="2084" y="26" width="124" height="52" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
  <text x="2146" y="59" fill="#cbd5e1" font-size="18" font-weight="700" text-anchor="middle">EN ▾</text>

  <rect x="2228" y="26" width="144" height="52" rx="14" fill="#0f172a" stroke="#06b6d4" stroke-opacity="0.5" stroke-width="2"/>
  <text x="2300" y="59" fill="#67e8f9" font-size="18" font-weight="700" text-anchor="middle">Coach ?</text>

  <circle cx="2420" cy="52" r="24" fill="#1e293b" stroke="#475569" stroke-width="2"/>
  <text x="2420" y="59" fill="#f8fafc" font-size="19" font-weight="800" text-anchor="middle">BA</text>

  <!-- Left Unified Navigation Sidebar (x=0..296, y=104..1440) -->
  <rect x="0" y="104" width="296" height="${H - 104}" fill="#070d1b"/>
  <line x1="296" y1="104" x2="296" y2="${H}" stroke="#1e293b" stroke-width="2"/>

  ${navItems
    .map((label, idx) => {
      const y = 144 + idx * 78
      const active = label === activeNav
      return `
      <rect x="22" y="${y}" width="252" height="62" rx="14" fill="${active ? '#0f2942' : 'transparent'}" stroke="${active ? '#22d3ee' : 'transparent'}" stroke-opacity="0.6" stroke-width="2"/>
      <circle cx="54" cy="${y + 31}" r="7" fill="${active ? '#22d3ee' : '#475569'}"/>
      <text x="76" y="${y + 38}" fill="${active ? '#ffffff' : '#94a3b8'}" font-size="21" font-weight="${active ? '700' : '500'}">${esc(label)}</text>
      `
    })
    .join('')}

  <!-- Sidebar Credits Footer -->
  <rect x="22" y="1286" width="252" height="118" rx="18" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
  <text x="44" y="1324" fill="#94a3b8" font-size="16" font-weight="600">STUDIO BALANCE</text>
  <text x="44" y="1364" fill="#ffffff" font-size="28" font-weight="800">${esc(creditsLabel)}</text>
  <rect x="180" y="1334" width="76" height="36" rx="10" fill="#06b6d4" fill-opacity="0.2" stroke="#22d3ee" stroke-width="1.5"/>
  <text x="218" y="1358" fill="#67e8f9" font-size="15" font-weight="700" text-anchor="middle">Top Up</text>

  <!-- Main Workspace Canvas (x=332..2520, y=132..1404) -->
  ${bodySvg}
</svg>`
}

// ---------------------------------------------------------------------------
// 1. Dashboard — Command Center & Featured Project
// ---------------------------------------------------------------------------
function svgDashboardCommandCenter() {
  return studioShell({
    routeLabel: '/dashboard',
    activeNav: 'Dashboard',
    bodySvg: `
      <!-- Greeting & Primary CTAs (y=136..244) -->
      <text x="348" y="186" fill="#ffffff" font-size="42" font-weight="800">Good morning, Brian</text>
      <text x="348" y="224" fill="#94a3b8" font-size="22">Your studio slate is locked and ready — 4 active productions across 2 workspaces.</text>

      <rect x="1936" y="150" width="248" height="64" rx="16" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="2060" y="191" fill="#e2e8f0" font-size="22" font-weight="700" text-anchor="middle">Series Room</text>

      <rect x="2208" y="150" width="292" height="64" rx="16" fill="url(#cyanGrad)"/>
      <text x="2354" y="191" fill="#ffffff" font-size="22" font-weight="800" text-anchor="middle">+ New Project</text>

      <!-- 4 Overview KPI Stat Cards (y=276..456) -->
      ${[
        { label: 'Active Projects', value: '6', sub: '4 in Production · 2 Blueprint', accent: '#38bdf8' },
        { label: 'Total Projects', value: '18', sub: '12 completed · 3 client orders', accent: '#818cf8' },
        { label: 'Series Room', value: '3', sub: '24 episodes across 4 seasons', accent: '#c084fc' },
        { label: 'Credits Available', value: '14,820', sub: 'Agency Scale Plan · Healthy', accent: '#34d399' },
      ]
        .map((kpi, i) => {
          const x = 348 + i * 544
          return `
          <rect x="${x}" y="276" width="520" height="176" rx="22" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
          <text x="${x + 30}" y="324" fill="#94a3b8" font-size="20" font-weight="600">${kpi.label}</text>
          <text x="${x + 30}" y="392" fill="${kpi.accent}" font-size="48" font-weight="800">${kpi.value}</text>
          <text x="${x + 30}" y="430" fill="#64748b" font-size="18" font-weight="500">${kpi.sub}</text>
          `
        })
        .join('')}

      <!-- Featured / Pinned Project Card (y=496..1236) -->
      <rect x="348" y="496" width="2152" height="740" rx="28" fill="#0f172a" stroke="#1e293b" stroke-width="2.5"/>
      <text x="388" y="548" fill="#38bdf8" font-size="19" font-weight="700" letter-spacing="1.6">CONTINUE WORKING · PINNED PROJECT</text>

      <!-- Left: Billboard Hero Image (x=388..1260, y=580..1186) -->
      <clipPath id="dashHero"><rect x="388" y="580" width="872" height="606" rx="22"/></clipPath>
      <image href="${IMG.billboard}" x="388" y="580" width="872" height="606" preserveAspectRatio="xMidYMid slice" clip-path="url(#dashHero)"/>
      <rect x="388" y="580" width="872" height="606" rx="22" fill="none" stroke="#334155" stroke-width="2"/>

      <rect x="412" y="606" width="320" height="44" rx="22" fill="#020617" fill-opacity="0.85" stroke="#22d3ee" stroke-width="1.5"/>
      <text x="572" y="635" fill="#67e8f9" font-size="18" font-weight="700" text-anchor="middle">Stage 2/2 · Production Stage</text>

      <rect x="748" y="606" width="128" height="44" rx="22" fill="#f59e0b" fill-opacity="0.22" stroke="#f59e0b" stroke-width="1.5"/>
      <text x="812" y="635" fill="#fde68a" font-size="18" font-weight="700" text-anchor="middle">★ Pinned</text>

      <!-- Image Action Buttons top-right of billboard -->
      <rect x="1032" y="606" width="206" height="44" rx="14" fill="#020617" fill-opacity="0.82" stroke="#475569" stroke-width="1.5"/>
      <text x="1135" y="634" fill="#f8fafc" font-size="17" font-weight="600" text-anchor="middle">Expand · Gen · Edit</text>

      <rect x="412" y="1116" width="824" height="48" rx="14" fill="#020617" fill-opacity="0.82"/>
      <text x="436" y="1147" fill="#e2e8f0" font-size="18" font-weight="600">Active 14m ago  ·  12 Scenes  ·  3 Collaborators  ·  Sci-Fi Thriller</text>

      <!-- Right: Title, Progress, 3-Col Health Strip (x=1304..2460, y=580..1186) -->
      <text x="1304" y="630" fill="#ffffff" font-size="40" font-weight="800">The Glass Ledger — Episode 1</text>
      <text x="1304" y="672" fill="#94a3b8" font-size="22">An archivist uncovers a time-locked ledger beneath Geneva before the vault seals.</text>

      <rect x="2276" y="594" width="184" height="44" rx="22" fill="#052e2b" stroke="#10b981" stroke-width="2"/>
      <text x="2368" y="623" fill="#6ee7b7" font-size="19" font-weight="700" text-anchor="middle">On Track</text>

      <!-- Progress bar -->
      <text x="1304" y="726" fill="#cbd5e1" font-size="19" font-weight="600">Production Progress · Clips &amp; FlowDirector QA</text>
      <text x="2460" y="726" fill="#38bdf8" font-size="20" font-weight="800" text-anchor="end">74%</text>
      <rect x="1304" y="742" width="1156" height="16" rx="8" fill="#1e293b"/>
      <rect x="1304" y="742" width="855" height="16" rx="8" fill="url(#cyanGrad)"/>

      <!-- 3-Column Health Grid (y=796..1076) -->
      <!-- Col 1: Budget -->
      <rect x="1304" y="796" width="368" height="276" rx="20" fill="#020617" stroke="#1e293b" stroke-width="2"/>
      <text x="1332" y="838" fill="#94a3b8" font-size="18" font-weight="700">PROJECT BUDGET</text>
      <text x="1332" y="896" fill="#ffffff" font-size="36" font-weight="800">1,420 / 2,200 cr</text>
      <text x="1332" y="934" fill="#64748b" font-size="18">Est. 640 cr remaining to master</text>
      <rect x="1332" y="958" width="312" height="12" rx="6" fill="#1e293b"/>
      <rect x="1332" y="958" width="200" height="12" rx="6" fill="#10b981"/>
      <rect x="1332" y="998" width="240" height="48" rx="12" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
      <text x="1452" y="1029" fill="#cbd5e1" font-size="17" font-weight="600" text-anchor="middle">Adjust Used Credits</text>

      <!-- Col 2: Audience Resonance -->
      <rect x="1698" y="796" width="368" height="276" rx="20" fill="#020617" stroke="#1e293b" stroke-width="2"/>
      <text x="1726" y="838" fill="#94a3b8" font-size="18" font-weight="700">AUDIENCE RESONANCE</text>
      <text x="1726" y="896" fill="#34d399" font-size="44" font-weight="800">91 / 100</text>
      <rect x="1726" y="920" width="234" height="36" rx="18" fill="#052e2b" stroke="#10b981" stroke-width="1.5"/>
      <text x="1843" y="944" fill="#6ee7b7" font-size="16" font-weight="700" text-anchor="middle">Greenlight Ready (85+)</text>
      <rect x="1726" y="982" width="312" height="12" rx="6" fill="#1e293b"/>
      <rect x="1726" y="982" width="284" height="12" rx="6" fill="url(#emeraldGrad)"/>
      <text x="1726" y="1032" fill="#94a3b8" font-size="17">Hook 94 · Pacing 89 · Arc 92</text>

      <!-- Col 3: Next Step -->
      <rect x="2092" y="796" width="368" height="276" rx="20" fill="#0b1730" stroke="#06b6d4" stroke-opacity="0.5" stroke-width="2"/>
      <text x="2120" y="838" fill="#67e8f9" font-size="18" font-weight="700">NEXT STEP</text>
      <text x="2120" y="886" fill="#ffffff" font-size="26" font-weight="800">Production Stage</text>
      <text x="2120" y="924" fill="#94a3b8" font-size="18">3 clips ready for FlowDirector</text>
      <text x="2120" y="952" fill="#94a3b8" font-size="18">QA before Scene 11 render.</text>
      <rect x="2120" y="990" width="312" height="58" rx="14" fill="url(#cyanGrad)"/>
      <text x="2276" y="1027" fill="#ffffff" font-size="20" font-weight="800" text-anchor="middle">Resume Production →</text>

      <!-- Cue Tip Banner (y=1108..1186) -->
      <rect x="1304" y="1108" width="1156" height="78" rx="16" fill="#172554" fill-opacity="0.55" stroke="#3b82f6" stroke-opacity="0.45" stroke-width="1.5"/>
      <text x="1338" y="1154" fill="#bfdbfe" font-size="19" font-weight="600">Studio Tip: Run FlowDirector QA across all 12 scenes before rendering your 4K Master to catch drift early.</text>

      <!-- Subtle bottom peek of Recent Work -->
      <rect x="348" y="1266" width="1280" height="130" rx="22" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="386" y="1322" fill="#ffffff" font-size="24" font-weight="700">Recent Work · Projects (6)  |  Series Room (3)</text>
      <text x="386" y="1364" fill="#64748b" font-size="19">Vance Family Memoir (82%) · Coastal Villa Tour (60%) · Solar Grid Training (100%)</text>

      <rect x="1658" y="1266" width="842" height="130" rx="22" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1696" y="1322" fill="#ffffff" font-size="24" font-weight="700">Studio Launchpad · 6 Quick Workflows</text>
      <text x="1696" y="1364" fill="#64748b" font-size="19">New Blueprint · White-Label Service · Import Script · BYOK Keys</text>
    `,
  })
}

// ---------------------------------------------------------------------------
// 2. Dashboard — Recent Work, Launchpad & Credit Forecast
// ---------------------------------------------------------------------------
function svgDashboardLaunchpadBudget() {
  const recentRows = [
    { img: IMG.twoshot, title: 'Vance Family Legacy Memoir', stage: 'Production Stage · 82%', time: '1h ago', pct: 82 },
    { img: IMG.propN, title: 'Malibu Coastal Residence Tour', stage: 'Screening Room · 94%', time: '3h ago', pct: 94 },
    { img: IMG.deck, title: 'Orbital Drift — Pilot', stage: 'Blueprint Room · 48%', time: 'Yesterday', pct: 48 },
    { img: IMG.vault, title: 'Enterprise Safety Series Ep. 4', stage: 'Production Stage · 65%', time: '2d ago', pct: 65 },
  ]
  const launchCards = [
    { title: 'New Film Blueprint', sub: 'Idea to illustrated beats', primary: true },
    { title: 'White-Label Service', sub: 'Client intake & portals' },
    { title: 'Import Script', sub: 'FDX, Fountain or PDF' },
    { title: 'Series Room', sub: 'Multi-episode bibles' },
    { title: 'BYOK Cloud Keys', sub: 'Route via your Vertex key' },
    { title: 'Studio Academy', sub: 'Guided tutorials & coach' },
  ]
  return studioShell({
    routeLabel: '/dashboard · Workspace & Forecast',
    activeNav: 'Dashboard',
    bodySvg: `
      <!-- Left: Recent Work Panel (x=348..1540, y=144..832) -->
      <rect x="348" y="144" width="1192" height="688" rx="26" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="202" fill="#ffffff" font-size="30" font-weight="800">Recent Work</text>

      <!-- Inline Tab Switcher -->
      <rect x="640" y="164" width="196" height="50" rx="14" fill="#06b6d4" fill-opacity="0.2" stroke="#22d3ee" stroke-width="1.5"/>
      <text x="738" y="196" fill="#ecfeff" font-size="19" font-weight="700" text-anchor="middle">Projects (6)</text>
      <rect x="850" y="164" width="218" height="50" rx="14" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="959" y="196" fill="#94a3b8" font-size="19" font-weight="600" text-anchor="middle">Series Room (3)</text>
      <text x="1496" y="196" fill="#38bdf8" font-size="20" font-weight="700" text-anchor="end">View all →</text>

      ${recentRows
        .map((row, idx) => {
          const y = 244 + idx * 140
          return `
          <rect x="384" y="${y}" width="1120" height="120" rx="18" fill="#020617" stroke="#1e293b" stroke-width="2"/>
          <clipPath id="rec${idx}"><rect x="402" y="${y + 16}" width="152" height="88" rx="12"/></clipPath>
          <image href="${row.img}" x="402" y="${y + 16}" width="152" height="88" preserveAspectRatio="xMidYMid slice" clip-path="url(#rec${idx})"/>
          <text x="580" y="${y + 48}" fill="#ffffff" font-size="23" font-weight="700">${esc(row.title)}</text>
          <text x="580" y="${y + 80}" fill="#94a3b8" font-size="18">${esc(row.stage)}  ·  ${row.time}</text>
          <rect x="580" y="${y + 94}" width="620" height="8" rx="4" fill="#1e293b"/>
          <rect x="580" y="${y + 94}" width="${Math.round(6.2 * row.pct)}" height="8" rx="4" fill="url(#cyanGrad)"/>
          <rect x="1316" y="${y + 34}" width="164" height="50" rx="12" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
          <text x="1398" y="${y + 66}" fill="#67e8f9" font-size="19" font-weight="700" text-anchor="middle">Resume →</text>
          `
        })
        .join('')}

      <!-- Right: 6-Card Studio Launchpad (x=1572..2500, y=144..832) -->
      <rect x="1572" y="144" width="928" height="688" rx="26" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1612" y="202" fill="#ffffff" font-size="30" font-weight="800">Studio Launchpad</text>
      <text x="1612" y="236" fill="#94a3b8" font-size="19">Launch any studio workflow in one click</text>

      ${launchCards
        .map((c, idx) => {
          const col = idx % 2
          const row = Math.floor(idx / 2)
          const x = 1612 + col * 432
          const y = 268 + row * 176
          return `
          <rect x="${x}" y="${y}" width="412" height="154" rx="20" fill="${c.primary ? '#0b2540' : '#020617'}" stroke="${c.primary ? '#22d3ee' : '#1e293b'}" stroke-width="2"/>
          <text x="${x + 28}" y="${y + 62}" fill="#ffffff" font-size="24" font-weight="800">${esc(c.title)}</text>
          <text x="${x + 28}" y="${y + 100}" fill="#94a3b8" font-size="19">${esc(c.sub)}</text>
          <text x="${x + 28}" y="${y + 132}" fill="${c.primary ? '#67e8f9' : '#38bdf8'}" font-size="17" font-weight="700">Launch →</text>
          `
        })
        .join('')}

      <!-- Bottom: Budget & Credit Forecast Widget (x=348..2500, y=868..1396) -->
      <rect x="348" y="868" width="2152" height="528" rx="26" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="928" fill="#ffffff" font-size="32" font-weight="800">Budget &amp; Credit Forecast</text>
      <text x="388" y="964" fill="#94a3b8" font-size="20">Monthly allowance burn, Top-Up Vault balance, and estimated pipeline completion cost</text>

      <rect x="1956" y="896" width="210" height="56" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="2061" y="931" fill="#e2e8f0" font-size="19" font-weight="700" text-anchor="middle">BYOK Keys</text>

      <rect x="2186" y="896" width="276" height="56" rx="14" fill="url(#emeraldGrad)"/>
      <text x="2324" y="931" fill="#022c22" font-size="19" font-weight="800" text-anchor="middle">Manage Plan &amp; Top-Up</text>

      <!-- 4 Forecast KPIs -->
      ${[
        { label: 'Available Credits', val: '14,820 cr', sub: '11,200 monthly + 3,620 Top-Up Vault', color: '#34d399' },
        { label: 'Monthly Used', val: '38%', sub: '6,800 of 18,000 monthly allowance', color: '#38bdf8' },
        { label: 'Est. Credits to Finish', val: '4,950 cr', sub: 'Across 6 active productions', color: '#a78bfa' },
        { label: 'Est. Pipeline Value', val: '$18,400', sub: 'Quoted client & series deliverables', color: '#fbbf24' },
      ]
        .map((m, i) => {
          const x = 388 + i * 524
          return `
          <rect x="${x}" y="998" width="500" height="176" rx="20" fill="#020617" stroke="#1e293b" stroke-width="2"/>
          <text x="${x + 28}" y="1044" fill="#94a3b8" font-size="19" font-weight="600">${m.label}</text>
          <text x="${x + 28}" y="1108" fill="${m.color}" font-size="40" font-weight="800">${m.val}</text>
          <text x="${x + 28}" y="1148" fill="#64748b" font-size="17">${m.sub}</text>
          `
        })
        .join('')}

      <!-- Allowance Progress & Advisory -->
      <text x="388" y="1234" fill="#cbd5e1" font-size="20" font-weight="700">Monthly Allowance Utilization (38%)  ·  +3,620 Top-Up Vault credits protected</text>
      <rect x="388" y="1256" width="1440" height="20" rx="10" fill="#1e293b"/>
      <rect x="388" y="1256" width="548" height="20" rx="10" fill="url(#cyanGrad)"/>
      <text x="388" y="1322" fill="#64748b" font-size="18">Resets on the 1st of next month · Unused Top-Up Vault lots never expire within their shelf life.</text>

      <rect x="1864" y="1208" width="598" height="154" rx="20" fill="#2e1a05" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="2"/>
      <text x="1896" y="1254" fill="#fde68a" font-size="21" font-weight="800">Budget Advisory · 1 Project Near Limit</text>
      <text x="1896" y="1290" fill="#fef3c7" font-size="18">Vance Memoir is at 86% of its 2,500 cr cap.</text>
      <rect x="1896" y="1308" width="198" height="38" rx="10" fill="#f59e0b" fill-opacity="0.25" stroke="#f59e0b" stroke-width="1.5"/>
      <text x="1995" y="1333" fill="#fef3c7" font-size="16" font-weight="700" text-anchor="middle">Review Credits →</text>
    `,
  })
}

// ---------------------------------------------------------------------------
// 3. Dashboard — Account Settings, Social OAuth, Billing & BYOK
// ---------------------------------------------------------------------------
function svgDashboardSettingsByok() {
  return studioShell({
    routeLabel: '/dashboard/settings/byok · Integrations · Billing',
    activeNav: 'Dashboard',
    bodySvg: `
      <text x="348" y="180" fill="#ffffff" font-size="38" font-weight="800">Account Settings, Integrations &amp; BYOK Cloud Keys</text>
      <text x="348" y="218" fill="#94a3b8" font-size="21">Profile localization, social publishing OAuth channels, Bring Your Own Key routing, and Dual Credit Pools.</text>

      <!-- Top-Left: Profile & Language (x=348..1400, y=252..760) -->
      <rect x="348" y="252" width="1052" height="508" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="308" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">PROFILE &amp; INTERFACE LOCALIZATION</text>
      <text x="388" y="352" fill="#ffffff" font-size="28" font-weight="800">Creator Identity &amp; Language Settings</text>

      <rect x="388" y="384" width="468" height="84" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="410" y="414" fill="#64748b" font-size="16">Display Name (Blueprint Credits)</text>
      <text x="410" y="448" fill="#f8fafc" font-size="22" font-weight="600">Brian Anderson · Harbor Studio</text>

      <rect x="884" y="384" width="476" height="84" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="906" y="414" fill="#64748b" font-size="16">Default UI &amp; Story Language</text>
      <text x="906" y="448" fill="#67e8f9" font-size="22" font-weight="700">English (EN) · 14 Studio Locales ▾</text>

      <rect x="388" y="496" width="972" height="148" rx="18" fill="#020617" stroke="#1e293b" stroke-width="2"/>
      <text x="416" y="538" fill="#e2e8f0" font-size="20" font-weight="700">Notifications &amp; Privacy Hygiene</text>
      <text x="416" y="576" fill="#94a3b8" font-size="18">✓ Production Agent milestone alerts  ·  ✓ Client Blueprint approvals  ·  ✓ Export Account Data</text>
      <text x="416" y="614" fill="#64748b" font-size="17">Zero training on studio projects · GDPR export &amp; purge ready</text>

      <rect x="388" y="672" width="236" height="54" rx="14" fill="url(#cyanGrad)"/>
      <text x="506" y="706" fill="#ffffff" font-size="19" font-weight="700" text-anchor="middle">Save Changes</text>

      <!-- Top-Right: Social Publishing OAuth (x=1432..2500, y=252..760) -->
      <rect x="1432" y="252" width="1068" height="508" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1472" y="308" fill="#a78bfa" font-size="18" font-weight="700" letter-spacing="1.4">DIRECT SOCIAL PUBLISHING OAUTH</text>
      <text x="1472" y="352" fill="#ffffff" font-size="28" font-weight="800">Connected Distribution Channels</text>

      ${[
        { name: 'YouTube Studio Channel', status: 'Connected · @HarborOriginals', btn: 'Switch Channel', color: '#ef4444' },
        { name: 'Facebook Pages', status: 'Connected · Harbor Legacy Films', btn: 'Manage Page', color: '#3b82f6' },
        { name: 'TikTok Creator Account', status: 'Ready · OAuth 2.0 Verified', btn: 'Connect TikTok', color: '#14b8a6' },
      ]
        .map((ch, idx) => {
          const y = 386 + idx * 116
          return `
          <rect x="1472" y="${y}" width="988" height="96" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
          <circle cx="1518" cy="${y + 48}" r="18" fill="${ch.color}"/>
          <text x="1556" y="${y + 42}" fill="#ffffff" font-size="22" font-weight="700">${ch.name}</text>
          <text x="1556" y="${y + 72}" fill="#94a3b8" font-size="18">${ch.status}</text>
          <rect x="2232" y="${y + 24}" width="204" height="48" rx="12" fill="#0f172a" stroke="#475569" stroke-width="1.5"/>
          <text x="2334" y="${y + 54}" fill="#e2e8f0" font-size="17" font-weight="700" text-anchor="middle">${ch.btn}</text>
          `
        })
        .join('')}

      <!-- Bottom-Left: BYOK Cloud Key Routing (x=348..1400, y=792..1396) -->
      <rect x="348" y="792" width="1052" height="604" rx="24" fill="#0f172a" stroke="#10b981" stroke-opacity="0.45" stroke-width="2"/>
      <text x="388" y="848" fill="#34d399" font-size="18" font-weight="700" letter-spacing="1.4">BRING YOUR OWN KEY (BYOK) CLOUD ROUTING</text>
      <text x="388" y="892" fill="#ffffff" font-size="30" font-weight="800">Encrypted Vertex AI Credentials</text>
      <text x="388" y="932" fill="#94a3b8" font-size="19">Route high-volume image, video, and audio rendering through your cloud billing account.</text>

      <rect x="388" y="968" width="972" height="84" rx="14" fill="#020617" stroke="#10b981" stroke-width="2"/>
      <text x="416" y="1002" fill="#64748b" font-size="16">Vertex AI API Key (AES-256 Encrypted at Rest)</text>
      <text x="416" y="1034" fill="#6ee7b7" font-size="22" font-family="monospace">AIzaSy••••••••••••••••••••••••••••••9K2m</text>

      <rect x="388" y="1080" width="972" height="128" rx="18" fill="#052e2b" fill-opacity="0.45" stroke="#10b981" stroke-opacity="0.4" stroke-width="1.5"/>
      <text x="416" y="1124" fill="#ecfdf5" font-size="22" font-weight="700">✓ BYOK Active · 20% Platform Fee Accounting Enabled</text>
      <text x="416" y="1162" fill="#a7f3d0" font-size="18">Blueprint Cost Estimator automatically reflects 80% lower platform credit consumption.</text>

      <rect x="388" y="1244" width="248" height="58" rx="14" fill="url(#emeraldGrad)"/>
      <text x="512" y="1281" fill="#022c22" font-size="20" font-weight="800" text-anchor="middle">Save / Rotate Key</text>
      <rect x="658" y="1244" width="198" height="58" rx="14" fill="#020617" stroke="#ef4444" stroke-opacity="0.6" stroke-width="2"/>
      <text x="757" y="1281" fill="#fca5a5" font-size="19" font-weight="700" text-anchor="middle">Remove Key</text>

      <!-- Bottom-Right: Billing, Top-Up Vault & Storage Hygiene (x=1432..2500, y=792..1396) -->
      <rect x="1432" y="792" width="1068" height="604" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1472" y="848" fill="#fbbf24" font-size="18" font-weight="700" letter-spacing="1.4">BILLING · DUAL CREDIT POOLS · STORAGE</text>
      <text x="1472" y="892" fill="#ffffff" font-size="30" font-weight="800">Agency Scale Plan &amp; Rollover Vault</text>

      ${[
        { pack: '$25 Starter Top-Up', cr: '+2,500 cr' },
        { pack: '$100 Studio Pack', cr: '+11,000 cr' },
        { pack: '$250 Agency Vault', cr: '+30,000 cr' },
      ]
        .map((p, i) => {
          const x = 1472 + i * 336
          return `
          <rect x="${x}" y="932" width="316" height="148" rx="18" fill="#020617" stroke="${i === 1 ? '#22d3ee' : '#334155'}" stroke-width="2"/>
          <text x="${x + 24}" y="980" fill="#cbd5e1" font-size="19" font-weight="700">${p.pack}</text>
          <text x="${x + 24}" y="1032" fill="#34d399" font-size="30" font-weight="800">${p.cr}</text>
          <text x="${x + 24}" y="1062" fill="#64748b" font-size="16">Rollover add-on lot</text>
          `
        })
        .join('')}

      <rect x="1472" y="1112" width="988" height="148" rx="18" fill="#020617" stroke="#1e293b" stroke-width="2"/>
      <text x="1504" y="1156" fill="#ffffff" font-size="22" font-weight="700">Storage Management · 41.2 GB / 100 GB Used (41%)</text>
      <rect x="1504" y="1176" width="920" height="14" rx="7" fill="#1e293b"/>
      <rect x="1504" y="1176" width="380" height="14" rx="7" fill="url(#amberGrad)"/>
      <text x="1504" y="1228" fill="#94a3b8" font-size="18">Search assets · Select All · Bulk Delete unused draft takes (12.4 GB reclaimable)</text>

      <rect x="1472" y="1286" width="300" height="56" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="1622" y="1321" fill="#e2e8f0" font-size="19" font-weight="700" text-anchor="middle">Manage Subscription ↗</text>
    `,
  })
}

// ---------------------------------------------------------------------------
// 4. Projects — Library, Triage & Bulk Operations
// ---------------------------------------------------------------------------
function svgProjectsLibraryFilters() {
  const cards = [
    { img: IMG.billboard, title: 'The Glass Ledger — Ep. 1', stage: 'Production Stage', status: 'Active', client: 'Series Ep 1', pct: 74 },
    { img: IMG.twoshot, title: 'Vance Family Legacy Memoir', stage: 'Production Stage', status: 'Active', client: 'Action Required', pct: 82 },
    { img: IMG.propN, title: 'Malibu Coastal Residence', stage: 'Blueprint Room', status: 'Active', client: 'Waiting on Client', pct: 55 },
  ]
  return studioShell({
    routeLabel: '/dashboard/projects',
    activeNav: 'Projects',
    bodySvg: `
      <!-- Header + Mode Switcher (y=134..242) -->
      <text x="348" y="182" fill="#ffffff" font-size="38" font-weight="800">Projects</text>
      <rect x="548" y="144" width="212" height="50" rx="14" fill="#06b6d4" fill-opacity="0.2" stroke="#22d3ee" stroke-width="2"/>
      <text x="654" y="176" fill="#ecfeff" font-size="19" font-weight="700" text-anchor="middle">My Projects (18)</text>
      <rect x="774" y="144" width="184" height="50" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="866" y="176" fill="#94a3b8" font-size="19" font-weight="600" text-anchor="middle">Sandbox (4)</text>

      <rect x="1724" y="144" width="224" height="52" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="1836" y="177" fill="#cbd5e1" font-size="19" font-weight="600" text-anchor="middle">Clients &amp; Ops</text>
      <rect x="1964" y="144" width="240" height="52" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="2084" y="177" fill="#cbd5e1" font-size="19" font-weight="600" text-anchor="middle">Producer &amp; Team</text>
      <rect x="2220" y="144" width="280" height="52" rx="14" fill="url(#cyanGrad)"/>
      <text x="2360" y="177" fill="#ffffff" font-size="20" font-weight="800" text-anchor="middle">+ New Project</text>

      <!-- Client Triage Bar (y=236..328) -->
      <rect x="348" y="236" width="2152" height="84" rx="18" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      ${[
        { label: 'All Projects (18)', active: true },
        { label: 'Client Orders (9)' },
        { label: 'Action Required (3)', warn: true },
        { label: 'Waiting on Client (4)' },
        { label: 'Client Approved (2)', ok: true },
      ]
        .map((pill, i) => {
          const x = 374 + i * 284
          return `
          <rect x="${x}" y="254" width="268" height="48" rx="12" fill="${pill.active ? '#1e293b' : pill.warn ? '#451a03' : pill.ok ? '#052e2b' : '#020617'}" stroke="${pill.active ? '#38bdf8' : pill.warn ? '#f59e0b' : pill.ok ? '#10b981' : '#334155'}" stroke-width="1.5"/>
          <text x="${x + 134}" y="285" fill="${pill.warn ? '#fde68a' : pill.ok ? '#6ee7b7' : '#f8fafc'}" font-size="18" font-weight="700" text-anchor="middle">${pill.label}</text>
          `
        })
        .join('')}
      <text x="2470" y="286" fill="#38bdf8" font-size="19" font-weight="700" text-anchor="end">Manage Intake &amp; Team →</text>

      <!-- Primary Stage + Search + View Switcher Toolbar (y=344..446) -->
      <rect x="348" y="344" width="2152" height="94" rx="18" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <rect x="372" y="366" width="520" height="50" rx="12" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="398" y="398" fill="#64748b" font-size="19">Search title, client, email, order code, or genre…</text>

      <rect x="916" y="366" width="166" height="50" rx="12" fill="#06b6d4" fill-opacity="0.2" stroke="#22d3ee" stroke-width="1.5"/>
      <text x="999" y="398" fill="#ecfeff" font-size="18" font-weight="700" text-anchor="middle">All Stages</text>
      <rect x="1094" y="366" width="194" height="50" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="1191" y="398" fill="#cbd5e1" font-size="18" font-weight="600" text-anchor="middle">Blueprint (6)</text>
      <rect x="1300" y="366" width="216" height="50" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="1408" y="398" fill="#cbd5e1" font-size="18" font-weight="600" text-anchor="middle">Production (12)</text>

      <rect x="1540" y="366" width="244" height="50" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="1662" y="398" fill="#cbd5e1" font-size="18" font-weight="600" text-anchor="middle">Sort: Recently Updated ▾</text>

      <rect x="1808" y="366" width="144" height="50" rx="12" fill="#1e1b4b" stroke="#818cf8" stroke-width="2"/>
      <text x="1880" y="398" fill="#c7d2fe" font-size="18" font-weight="700" text-anchor="middle">☑ Select</text>

      <rect x="1976" y="366" width="500" height="50" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <rect x="1982" y="372" width="160" height="38" rx="9" fill="#0f2942"/>
      <text x="2062" y="398" fill="#67e8f9" font-size="18" font-weight="700" text-anchor="middle">Grid</text>
      <text x="2224" y="398" fill="#94a3b8" font-size="18" font-weight="600" text-anchor="middle">List</text>
      <text x="2390" y="398" fill="#94a3b8" font-size="18" font-weight="600" text-anchor="middle">Kanban</text>

      <!-- Agency Filter Row (y=458..540) -->
      <rect x="348" y="458" width="2152" height="76" rx="16" fill="#091224" stroke="#1e293b" stroke-width="2"/>
      <rect x="372" y="472" width="380" height="48" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="396" y="503" fill="#cbd5e1" font-size="18" font-weight="600">Assigned PM: Elena Morales (ES/EN) ▾</text>
      <rect x="774" y="472" width="340" height="48" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="798" y="503" fill="#cbd5e1" font-size="18" font-weight="600">Client Locale: All 14 Locales ▾</text>
      <rect x="1136" y="472" width="390" height="48" rx="12" fill="#020617" stroke="#334155" stroke-width="1.5"/>
      <text x="1160" y="503" fill="#cbd5e1" font-size="18" font-weight="600">Vertical: Video Memoir / Real Estate ▾</text>

      <!-- Bulk Selection Action Bar (y=558..642) -->
      <rect x="348" y="558" width="2152" height="80" rx="16" fill="#172554" fill-opacity="0.65" stroke="#38bdf8" stroke-width="2"/>
      <text x="384" y="606" fill="#ffffff" font-size="22" font-weight="800">3 Projects Selected</text>
      <text x="646" y="606" fill="#93c5fd" font-size="19" font-weight="600">Select all on page  ·  Done</text>

      <rect x="1508" y="574" width="290" height="48" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <text x="1653" y="605" fill="#e0f2fe" font-size="18" font-weight="700" text-anchor="middle">Assign PM… ▾</text>
      <rect x="1818" y="574" width="290" height="48" rx="12" fill="#052e2b" stroke="#10b981" stroke-width="1.5"/>
      <text x="1963" y="605" fill="#6ee7b7" font-size="18" font-weight="700" text-anchor="middle">✓ Mark Completed</text>
      <rect x="2128" y="574" width="340" height="48" rx="12" fill="#0f172a" stroke="#64748b" stroke-width="1.5"/>
      <text x="2298" y="605" fill="#e2e8f0" font-size="18" font-weight="700" text-anchor="middle">Archive Selected</text>

      <!-- 3 Project Cards below (y=672..1384) -->
      ${cards
        .map((c, i) => {
          const x = 348 + i * 728
          return `
          <rect x="${x}" y="672" width="696" height="712" rx="24" fill="#0f172a" stroke="${i === 1 ? '#38bdf8' : '#1e293b'}" stroke-width="2"/>
          <clipPath id="pc${i}"><rect x="${x + 20}" y="692" width="656" height="320" rx="16"/></clipPath>
          <image href="${c.img}" x="${x + 20}" y="692" width="656" height="320" preserveAspectRatio="xMidYMid slice" clip-path="url(#pc${i})"/>
          <rect x="${x + 36}" y="710" width="218" height="38" rx="19" fill="#020617" fill-opacity="0.86" stroke="#22d3ee" stroke-width="1.5"/>
          <text x="${x + 145}" y="735" fill="#67e8f9" font-size="16" font-weight="700" text-anchor="middle">${c.stage}</text>
          <rect x="${x + 450}" y="710" width="208" height="38" rx="19" fill="#020617" fill-opacity="0.86" stroke="#f59e0b" stroke-width="1.5"/>
          <text x="${x + 554}" y="735" fill="#fde68a" font-size="16" font-weight="700" text-anchor="middle">${c.client}</text>
          <text x="${x + 28}" y="1062" fill="#ffffff" font-size="26" font-weight="800">${esc(c.title)}</text>
          <text x="${x + 28}" y="1102" fill="#94a3b8" font-size="19">Status: ${c.status}  ·  Director 92  ·  Audience 91</text>
          <rect x="${x + 28}" y="1128" width="640" height="12" rx="6" fill="#1e293b"/>
          <rect x="${x + 28}" y="1128" width="${Math.round(6.4 * c.pct)}" height="12" rx="6" fill="url(#cyanGrad)"/>
          <rect x="${x + 28}" y="1166" width="640" height="96" rx="14" fill="#020617" stroke="#1e293b" stroke-width="1.5"/>
          <text x="${x + 50}" y="1206" fill="#94a3b8" font-size="18">Credits Used: 1,420 / 2,200 cr (On Track)</text>
          <text x="${x + 50}" y="1240" fill="#6ee7b7" font-size="17">Est. Left: 640 cr  ·  Calculator  ·  Adjust</text>
          <rect x="${x + 28}" y="1288" width="548" height="62" rx="14" fill="url(#cyanGrad)"/>
          <text x="${x + 302}" y="1327" fill="#ffffff" font-size="21" font-weight="800" text-anchor="middle">Resume ${c.stage} →</text>
          <rect x="${x + 594}" y="1288" width="74" height="62" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
          <text x="${x + 631}" y="1327" fill="#e2e8f0" font-size="26" font-weight="800" text-anchor="middle">⋮</text>
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 5. Projects — Card, Budget Calculator & Promote to Series
// ---------------------------------------------------------------------------
function svgProjectsCardBudget() {
  return studioShell({
    routeLabel: '/dashboard/projects · Budget & Promote',
    activeNav: 'Projects',
    bodySvg: `
      <!-- Left: Expanded Project Card (x=348..1460, y=148..1384) -->
      <rect x="348" y="148" width="1112" height="1236" rx="28" fill="#0f172a" stroke="#1e293b" stroke-width="2.5"/>

      <!-- Pin Star + Stage + Series Badges (y=176..310) -->
      <rect x="384" y="182" width="134" height="48" rx="24" fill="#f59e0b" fill-opacity="0.22" stroke="#f59e0b" stroke-width="2"/>
      <text x="451" y="213" fill="#fde68a" font-size="19" font-weight="800" text-anchor="middle">★ Pinned</text>
      <rect x="536" y="182" width="320" height="48" rx="24" fill="#0b2540" stroke="#22d3ee" stroke-width="2"/>
      <text x="696" y="213" fill="#67e8f9" font-size="19" font-weight="700" text-anchor="middle">Stage 2/2 · Production Stage</text>
      <rect x="874" y="182" width="236" height="48" rx="24" fill="#312e81" stroke="#818cf8" stroke-width="2"/>
      <text x="992" y="213" fill="#c7d2fe" font-size="19" font-weight="700" text-anchor="middle">Standalone Film</text>

      <!-- Inline Status Dropdown -->
      <rect x="1196" y="182" width="224" height="48" rx="14" fill="#052e2b" stroke="#10b981" stroke-width="2"/>
      <text x="1308" y="213" fill="#6ee7b7" font-size="19" font-weight="700" text-anchor="middle">Status: Active ▾</text>

      <clipPath id="cardBig"><rect x="384" y="256" width="1036" height="420" rx="20"/></clipPath>
      <image href="${IMG.billboard}" x="384" y="256" width="1036" height="420" preserveAspectRatio="xMidYMid slice" clip-path="url(#cardBig)"/>

      <text x="384" y="732" fill="#ffffff" font-size="38" font-weight="800">The Glass Ledger</text>
      <text x="384" y="774" fill="#94a3b8" font-size="22">8m 20s · 12 Scenes · Updated 12m ago</text>

      <!-- Review Scores Row -->
      <rect x="384" y="806" width="504" height="104" rx="18" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="414" y="846" fill="#94a3b8" font-size="18" font-weight="600">DIRECTOR REVIEW SCORE</text>
      <text x="414" y="892" fill="#38bdf8" font-size="34" font-weight="800">92 / 100 · Cinematic Lock</text>

      <rect x="916" y="806" width="504" height="104" rx="18" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="946" y="846" fill="#94a3b8" font-size="18" font-weight="600">AUDIENCE RESONANCE</text>
      <text x="946" y="892" fill="#34d399" font-size="34" font-weight="800">91 / 100 · Greenlight Ready</text>

      <!-- Credits & Budget Box -->
      <rect x="384" y="940" width="1036" height="236" rx="20" fill="#020617" stroke="#10b981" stroke-opacity="0.55" stroke-width="2"/>
      <text x="416" y="986" fill="#ffffff" font-size="24" font-weight="800">Credits &amp; Production Budget</text>
      <text x="416" y="1034" fill="#cbd5e1" font-size="22">Used: <tspan fill="#ffffff" font-weight="800">1,420 cr</tspan>   ·   Target Budget: <tspan fill="#38bdf8" font-weight="800">2,200 cr</tspan>   ·   Est. Left: <tspan fill="#34d399" font-weight="800">640 cr</tspan></text>
      <rect x="416" y="1062" width="972" height="16" rx="8" fill="#1e293b"/>
      <rect x="416" y="1062" width="628" height="16" rx="8" fill="url(#emeraldGrad)"/>
      <rect x="416" y="1104" width="278" height="50" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5"/>
      <text x="555" y="1136" fill="#67e8f9" font-size="18" font-weight="700" text-anchor="middle">Open Budget Calculator</text>
      <rect x="716" y="1104" width="240" height="50" rx="12" fill="#0f172a" stroke="#475569" stroke-width="1.5"/>
      <text x="836" y="1136" fill="#e2e8f0" font-size="18" font-weight="700" text-anchor="middle">Adjust Used Credits</text>

      <!-- Footer Resume CTA -->
      <rect x="384" y="1216" width="892" height="72" rx="16" fill="url(#cyanGrad)"/>
      <text x="830" y="1261" fill="#ffffff" font-size="24" font-weight="800" text-anchor="middle">Resume Production Stage →</text>
      <rect x="1300" y="1216" width="120" height="72" rx="16" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="1360" y="1262" fill="#ffffff" font-size="30" font-weight="800" text-anchor="middle">⋮</text>

      <!-- Right Top: Budget Management Dialog Preview (x=1504..2500, y=148..708) -->
      <rect x="1504" y="148" width="996" height="560" rx="26" fill="#0f172a" stroke="#38bdf8" stroke-opacity="0.55" stroke-width="2"/>
      <text x="1548" y="206" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">PRODUCTION BUDGET MANAGEMENT</text>
      <text x="1548" y="250" fill="#ffffff" font-size="30" font-weight="800">Lock Project Credit Ceiling &amp; Margin</text>
      <text x="1548" y="290" fill="#94a3b8" font-size="19">Prevent runaway retakes across client orders and episodic slates.</text>

      <rect x="1548" y="328" width="440" height="118" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="1576" y="368" fill="#94a3b8" font-size="18">Target Credit Ceiling</text>
      <text x="1576" y="418" fill="#ffffff" font-size="34" font-weight="800">2,200 credits</text>

      <rect x="2016" y="328" width="440" height="118" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="2044" y="368" fill="#94a3b8" font-size="18">Projected Variance</text>
      <text x="2044" y="418" fill="#34d399" font-size="34" font-weight="800">-140 cr Under Cap</text>

      <rect x="1548" y="476" width="908" height="112" rx="16" fill="#020617" stroke="#1e293b" stroke-width="2"/>
      <text x="1576" y="518" fill="#cbd5e1" font-size="19">Stills: 320 cr  ·  Audio &amp; Score: 240 cr  ·  Motion Clips: 1,280 cr  ·  Master Render: 220 cr</text>
      <text x="1576" y="558" fill="#64748b" font-size="18">Warning threshold triggers Dashboard advisory at 85% utilization.</text>

      <rect x="1548" y="616" width="290" height="58" rx="14" fill="url(#emeraldGrad)"/>
      <text x="1693" y="652" fill="#022c22" font-size="20" font-weight="800" text-anchor="middle">Save Target Budget</text>

      <!-- Right Bottom: Overflow Actions Menu (x=1504..2500, y=744..1384) -->
      <rect x="1504" y="744" width="996" height="640" rx="26" fill="#0f172a" stroke="#818cf8" stroke-opacity="0.55" stroke-width="2"/>
      <text x="1548" y="802" fill="#a78bfa" font-size="18" font-weight="700" letter-spacing="1.4">PROJECT OVERFLOW ACTIONS (⋮)</text>
      <text x="1548" y="846" fill="#ffffff" font-size="30" font-weight="800">Lifecycle, Artwork &amp; Promote to Series</text>

      ${[
        { label: 'Promote to Series', desc: 'Elevates cast, locations & art style into Episode 1 of a new Series Room', hi: true },
        { label: 'Duplicate Project', desc: 'Clone blueprint, continuity references & settings into a fresh draft' },
        { label: 'Edit Thumbnail Prompt / Quick Generate', desc: 'Customize or regenerate billboard key art directly from card' },
        { label: 'Copy Project ID · Archive · Delete', desc: 'Safe confirmation dialog & instant archive restoration' },
      ]
        .map((item, idx) => {
          const y = 882 + idx * 116
          return `
          <rect x="1548" y="${y}" width="908" height="98" rx="16" fill="${item.hi ? '#1e1b4b' : '#020617'}" stroke="${item.hi ? '#818cf8' : '#1e293b'}" stroke-width="2"/>
          <text x="1580" y="${y + 42}" fill="${item.hi ? '#e0e7ff' : '#ffffff'}" font-size="22" font-weight="800">${item.hi ? '★ ' : ''}${esc(item.label)}</text>
          <text x="1580" y="${y + 76}" fill="#94a3b8" font-size="18">${esc(item.desc)}</text>
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 6. Projects — 6-Stage Agency Kanban Pipeline
// ---------------------------------------------------------------------------
function svgProjectsKanban() {
  const cols = [
    {
      name: '1. Client Intake',
      count: 2,
      color: '#38bdf8',
      cards: [
        { title: 'Martinez 50th Memoir', client: 'Sofia M. · ES', price: '$1,450', sla: 'On Track', slaBg: '#052e2b', slaFg: '#6ee7b7', date: '2026-12-22', pm: 'Elena M.' },
        { title: 'Beverly Hills Villa', client: 'Apex Realty · EN', price: '$950', sla: 'Due Soon', slaBg: '#451a03', slaFg: '#fde68a', date: '2026-12-16', pm: 'Devon K.' },
      ],
    },
    {
      name: '2. Blueprint Room',
      count: 2,
      color: '#a78bfa',
      cards: [
        { title: 'Solar Tech Onboarding', client: 'Helios Corp · EN', price: '$2,400', sla: 'On Track', slaBg: '#052e2b', slaFg: '#6ee7b7', date: '2026-12-24', pm: 'Brian A.' },
        { title: 'Kowalski Heritage', client: 'Marek K. · EN', price: '$1,200', sla: 'Waiting >48h', slaBg: '#422006', slaFg: '#fdba74', date: '2026-12-19', pm: 'Elena M.' },
      ],
    },
    {
      name: '3. Storyboard & Cast',
      count: 1,
      color: '#c084fc',
      cards: [
        { title: 'Kyoto Tea Brand Film', client: 'Sora Tea · JA', price: '$3,100', sla: 'On Track', slaBg: '#052e2b', slaFg: '#6ee7b7', date: '2026-12-28', pm: 'Kenji T.' },
      ],
    },
    {
      name: '4. Production & Render',
      count: 2,
      color: '#10b981',
      cards: [
        { title: 'Vance Family Memoir', client: 'Claire V. · EN', price: '$1,850', sla: 'Overdue', slaBg: '#450a0a', slaFg: '#fca5a5', date: '2026-12-12', pm: 'Brian A.' },
        { title: 'Napa Vineyard Launch', client: 'Crest Estates · EN', price: '$2,200', sla: 'On Track', slaBg: '#052e2b', slaFg: '#6ee7b7', date: '2026-12-21', pm: 'Devon K.' },
      ],
    },
    {
      name: '5. Client Review',
      count: 1,
      color: '#f59e0b',
      cards: [
        { title: 'Malibu Residence Tour', client: 'Pacific Lux · EN', price: '$1,600', sla: 'Due Soon', slaBg: '#451a03', slaFg: '#fde68a', date: '2026-12-15', pm: 'Devon K.' },
      ],
    },
    {
      name: '6. Delivered',
      count: 2,
      color: '#22c55e',
      cards: [
        { title: 'Harrington Tribute', client: 'Grace H. · EN', price: '$1,500', sla: 'Delivered', slaBg: '#052e2b', slaFg: '#86efac', date: '2026-12-10', pm: 'Elena M.' },
        { title: 'BioLab Safety Series', client: 'MedCore · PT', price: '$4,200', sla: 'Delivered', slaBg: '#052e2b', slaFg: '#86efac', date: '2026-12-08', pm: 'Brian A.' },
      ],
    },
  ]

  return studioShell({
    routeLabel: '/dashboard/projects · Agency Kanban Pipeline',
    activeNav: 'Projects',
    bodySvg: `
      <text x="348" y="180" fill="#ffffff" font-size="36" font-weight="800">Agency Kanban Pipeline (6 Standardized Delivery Stages)</text>
      <text x="348" y="216" fill="#94a3b8" font-size="20">Monitor SLA health, update target delivery dates inline, and move client orders across stages.</text>

      <!-- 6 Columns (x=344..2516, y=248..1396) -->
      ${cols
        .map((col, ci) => {
          const x = 344 + ci * 364
          return `
          <rect x="${x}" y="248" width="348" height="1148" rx="20" fill="#091122" stroke="#1e293b" stroke-width="2"/>
          <rect x="${x}" y="248" width="348" height="6" rx="3" fill="${col.color}"/>
          <text x="${x + 20}" y="294" fill="#ffffff" font-size="20" font-weight="800">${esc(col.name)}</text>
          <rect x="${x + 292}" y="268" width="38" height="34" rx="10" fill="#1e293b"/>
          <text x="${x + 311}" y="291" fill="#cbd5e1" font-size="16" font-weight="700" text-anchor="middle">${col.count}</text>

          ${col.cards
            .map((card, ki) => {
              const cy = 324 + ki * 420
              return `
              <rect x="${x + 14}" y="${cy}" width="320" height="394" rx="18" fill="#0f172a" stroke="#334155" stroke-width="2"/>
              <rect x="${x + 28}" y="${cy + 18}" width="136" height="32" rx="10" fill="${card.slaBg}"/>
              <text x="${x + 96}" y="${cy + 40}" fill="${card.slaFg}" font-size="15" font-weight="800" text-anchor="middle">${esc(card.sla)}</text>
              <text x="${x + 316}" y="${cy + 40}" fill="#34d399" font-size="18" font-weight="800" text-anchor="end">${card.price}</text>

              <text x="${x + 28}" y="${cy + 88}" fill="#ffffff" font-size="21" font-weight="800">${esc(card.title)}</text>
              <text x="${x + 28}" y="${cy + 120}" fill="#94a3b8" font-size="17">${esc(card.client)}</text>
              <text x="${x + 28}" y="${cy + 150}" fill="#64748b" font-size="16">PM: ${esc(card.pm)}</text>

              <!-- Target Date Picker -->
              <text x="${x + 28}" y="${cy + 198}" fill="#94a3b8" font-size="15" font-weight="700">TARGET DELIVERY DATE</text>
              <rect x="${x + 28}" y="${cy + 210}" width="292" height="44" rx="10" fill="#020617" stroke="#334155" stroke-width="1.5"/>
              <text x="${x + 44}" y="${cy + 238}" fill="#e2e8f0" font-size="17" font-family="monospace">${card.date}</text>

              <!-- Stage Move Selector -->
              <text x="${x + 28}" y="${cy + 284}" fill="#94a3b8" font-size="15" font-weight="700">MOVE STAGE</text>
              <rect x="${x + 28}" y="${cy + 296}" width="292" height="44" rx="10" fill="#020617" stroke="#22d3ee" stroke-opacity="0.5" stroke-width="1.5"/>
              <text x="${x + 44}" y="${cy + 324}" fill="#67e8f9" font-size="16" font-weight="700">${esc(col.name)} ▾</text>

              <text x="${x + 316}" y="${cy + 372}" fill="#38bdf8" font-size="16" font-weight="700" text-anchor="end">Open Studio ↗</text>
              `
            })
            .join('')}
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 7. Series Room — Reference Library (Cast / Locations / Props / Transfer)
// ---------------------------------------------------------------------------
function svgSeriesReferenceLibrary() {
  const cast = [
    { img: IMG.elara, name: 'Dr. Elara Vance', role: 'Protagonist · Archivist', meta: 'EP 1–8 · Voice Locked · 3 Wardrobes' },
    { img: IMG.marcus, name: 'Marcus Thorne', role: 'Antagonist · Syndicate', meta: 'EP 1–8 · Voice Locked · 2 Wardrobes' },
    { img: IMG.aris, name: 'Aris Lindholm', role: 'Mentor · Historian', meta: 'EP 1–6 · Voice Locked · 2 Wardrobes' },
  ]
  const locs = [
    { img: IMG.vault, name: 'Geneva Archive Vault', meta: 'EP 1, 3, 5, 8 · Directed Plate Locked' },
    { img: IMG.deck, name: 'Alpine Observation Deck', meta: 'EP 2, 4, 7 · Twilight & Storm Variants' },
    { img: IMG.key, name: 'Brass Chrono-Key (Prop)', meta: 'Signature Object · EP 1–8 Continuity' },
    { img: IMG.ledger, name: 'The Glass Ledger (Prop)', meta: 'Hero MacGuffin · Macro Detail Locked' },
  ]
  return studioShell({
    routeLabel: '/dashboard/series/glass-ledger?tab=reference-library',
    activeNav: 'Series Room',
    bodySvg: `
      <!-- Header + Transfer Controls (y=136..250) -->
      <text x="348" y="184" fill="#ffffff" font-size="38" font-weight="800">The Glass Ledger — Series Reference Library</text>
      <text x="348" y="220" fill="#94a3b8" font-size="20">Shared visual vault locked across all 8 episodes with bi-directional Import / Export diff transfers.</text>

      <rect x="1556" y="146" width="336" height="58" rx="14" fill="#0f172a" stroke="#818cf8" stroke-width="2"/>
      <text x="1724" y="183" fill="#c7d2fe" font-size="19" font-weight="700" text-anchor="middle">↓ Reference Library Import</text>

      <rect x="1912" y="146" width="268" height="58" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="2046" y="183" fill="#e2e8f0" font-size="19" font-weight="600" text-anchor="middle">Target: EP 2 ▾</text>

      <rect x="2196" y="146" width="304" height="58" rx="14" fill="url(#violetGrad)"/>
      <text x="2348" y="183" fill="#ffffff" font-size="19" font-weight="800" text-anchor="middle">↑ Export to Episode</text>

      <!-- Episode Filter Strip (y=260..344) -->
      <rect x="348" y="260" width="2152" height="76" rx="16" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      ${['All Episodes', 'EP 1', 'EP 2', 'EP 3', 'EP 4', 'EP 5', 'EP 6', 'EP 7', 'EP 8']
        .map((ep, i) => {
          const x = 372 + i * 162
          const active = i === 0
          return `
          <rect x="${x}" y="274" width="${i === 0 ? 150 : 126}" height="48" rx="12" fill="${active ? '#312e81' : '#020617'}" stroke="${active ? '#818cf8' : '#334155'}" stroke-width="1.5"/>
          <text x="${x + (i === 0 ? 75 : 63)}" y="305" fill="${active ? '#ffffff' : '#94a3b8'}" font-size="18" font-weight="700" text-anchor="middle">${ep}</text>
          `
        })
        .join('')}

      <!-- Entity Sub-Tabs: Cast / Locations / Props / Settings (y=364..428) -->
      ${[
        { label: 'Cast (3)', active: true },
        { label: 'Locations (5)' },
        { label: 'Props / Objects (4)' },
        { label: 'Visual Settings' },
      ]
        .map((t, i) => {
          const x = 348 + i * 276
          return `
          <rect x="${x}" y="364" width="260" height="56" rx="14" fill="${t.active ? '#1e1b4b' : '#0f172a'}" stroke="${t.active ? '#a78bfa' : '#1e293b'}" stroke-width="2"/>
          <text x="${x + 130}" y="399" fill="${t.active ? '#ffffff' : '#94a3b8'}" font-size="20" font-weight="700" text-anchor="middle">${t.label}</text>
          `
        })
        .join('')}

      <!-- Cast Row (y=446..930) -->
      ${cast
        .map((c, i) => {
          const x = 348 + i * 728
          return `
          <rect x="${x}" y="446" width="696" height="476" rx="22" fill="#0f172a" stroke="#334155" stroke-width="2"/>
          <clipPath id="scast${i}"><rect x="${x + 20}" y="466" width="656" height="296" rx="16"/></clipPath>
          <image href="${c.img}" x="${x + 20}" y="466" width="656" height="296" preserveAspectRatio="xMidYMid slice" clip-path="url(#scast${i})"/>
          <text x="${x + 28}" y="806" fill="#ffffff" font-size="26" font-weight="800">${esc(c.name)}</text>
          <text x="${x + 28}" y="840" fill="#a78bfa" font-size="19" font-weight="600">${esc(c.role)}</text>
          <text x="${x + 28}" y="874" fill="#94a3b8" font-size="18">${esc(c.meta)}</text>
          <text x="${x + 664}" y="874" fill="#38bdf8" font-size="18" font-weight="700" text-anchor="end">Edit in Production ↗</text>
          `
        })
        .join('')}

      <!-- Locations & Props Preview Strip (y=956..1396) -->
      <text x="348" y="996" fill="#e2e8f0" font-size="24" font-weight="800">Locked Locations &amp; Signature Props Across Season 1</text>
      ${locs
        .map((l, i) => {
          const x = 348 + i * 544
          return `
          <rect x="${x}" y="1020" width="520" height="364" rx="20" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
          <clipPath id="sloc${i}"><rect x="${x + 16}" y="1036" width="488" height="228" rx="14"/></clipPath>
          <image href="${l.img}" x="${x + 16}" y="1036" width="488" height="228" preserveAspectRatio="xMidYMid slice" clip-path="url(#sloc${i})"/>
          <text x="${x + 24}" y="1308" fill="#ffffff" font-size="22" font-weight="700">${esc(l.name)}</text>
          <text x="${x + 24}" y="1346" fill="#94a3b8" font-size="17">${esc(l.meta)}</text>
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 8. Series Room — Publish & Distribute Hub
// ---------------------------------------------------------------------------
function svgSeriesPublishDistribute() {
  const eps = [
    { code: 'S1E1', title: 'The Vault Beneath Geneva', yt: 'YouTube ✓', pack: 'Packaged (7 Langs)', notif: 'Notified 412' },
    { code: 'S1E2', title: 'Echoes on the Ridge', yt: 'YouTube ✓', pack: 'Packaged (7 Langs)', notif: 'Notified 412' },
    { code: 'S1E3', title: 'The Brass Meridian', yt: 'Ready to Ship', pack: 'Packaged (EN/ES)', notif: 'Draft' },
    { code: 'S1E4', title: 'Cold Ledger', yt: 'In Production', pack: 'Pending', notif: '—' },
  ]
  return studioShell({
    routeLabel: '/dashboard/series/glass-ledger?tab=publishing',
    activeNav: 'Series Room',
    bodySvg: `
      <text x="348" y="180" fill="#ffffff" font-size="38" font-weight="800">Series Publish &amp; Distribute Hub</text>
      <text x="348" y="216" fill="#94a3b8" font-size="20">Sync YouTube playlists, manage multilingual opt-in subscribers, and ship episodes with zero-login client links.</text>

      <!-- Card 1: Publishing Mode & Playlists (x=348..1400, y=248..690) -->
      <rect x="348" y="248" width="1052" height="442" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="302" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">AUDIENCE MODE &amp; YOUTUBE PLAYLIST TAXONOMY</text>
      <text x="388" y="344" fill="#ffffff" font-size="28" font-weight="800">Creator Public · Season Playlist Automation</text>

      ${['Family Legacy', 'Creator Public ✓', 'Brand Studio']
        .map((m, i) => {
          const x = 388 + i * 326
          const active = i === 1
          return `
          <rect x="${x}" y="374" width="308" height="56" rx="14" fill="${active ? '#1e1b4b' : '#020617'}" stroke="${active ? '#818cf8' : '#334155'}" stroke-width="2"/>
          <text x="${x + 154}" y="409" fill="${active ? '#ffffff' : '#94a3b8'}" font-size="19" font-weight="700" text-anchor="middle">${m}</text>
          `
        })
        .join('')}

      <text x="388" y="472" fill="#cbd5e1" font-size="19" font-weight="600">Playlist Taxonomy: Single List  ·  Family Branch  ·  Time Period</text>
      <text x="388" y="510" fill="#6ee7b7" font-size="18">☑ 7-Day YouTube Hype Launch CTA Enabled · Policy &amp; RPM Guardrails Verified</text>

      <rect x="388" y="556" width="248" height="58" rx="14" fill="url(#violetGrad)"/>
      <text x="512" y="592" fill="#ffffff" font-size="19" font-weight="800" text-anchor="middle">Sync Playlists</text>
      <rect x="656" y="556" width="248" height="58" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="780" y="592" fill="#e2e8f0" font-size="19" font-weight="700" text-anchor="middle">Backfill Links</text>

      <!-- Card 2: Series Join Code & Premiere Hub (x=1432..2500, y=248..690) -->
      <rect x="1432" y="248" width="1068" height="442" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1472" y="302" fill="#a78bfa" font-size="18" font-weight="700" letter-spacing="1.4">SERIES JOIN CODE &amp; PREMIERE HUB</text>
      <text x="1472" y="344" fill="#ffffff" font-size="28" font-weight="800">Audience Onboarding &amp; Channel Binding</text>

      <rect x="1472" y="378" width="988" height="96" rx="16" fill="#020617" stroke="#22d3ee" stroke-opacity="0.5" stroke-width="2"/>
      <text x="1504" y="418" fill="#94a3b8" font-size="17">SERIES JOIN CODE</text>
      <text x="1504" y="454" fill="#67e8f9" font-size="28" font-family="monospace" font-weight="800">GLASS-S1-94K2</text>
      <rect x="2186" y="398" width="248" height="54" rx="12" fill="#0f2942" stroke="#22d3ee" stroke-width="1.5"/>
      <text x="2310" y="432" fill="#ecfeff" font-size="18" font-weight="700" text-anchor="middle">Copy Join Link</text>

      <rect x="1472" y="502" width="988" height="148" rx="16" fill="#020617" stroke="#1e293b" stroke-width="2"/>
      <text x="1504" y="544" fill="#ffffff" font-size="21" font-weight="700">Premiere Hub: sceneflowai.studio/join/glass-ledger ↗</text>
      <text x="1504" y="586" fill="#34d399" font-size="19">✓ Bound Client YouTube Channel: @HarborOriginals (Active)</text>
      <text x="1504" y="622" fill="#94a3b8" font-size="17">Viewers opt in once and receive localized release alerts for every new episode.</text>

      <!-- Bottom-Left: Channel Subscribers (x=348..1260, y=724..1396) -->
      <rect x="348" y="724" width="912" height="672" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="778" fill="#34d399" font-size="18" font-weight="700" letter-spacing="1.4">MULTILINGUAL OPT-IN SUBSCRIBERS</text>
      <text x="388" y="822" fill="#ffffff" font-size="28" font-weight="800">412 Confirmed · 28 Pending</text>

      <text x="388" y="870" fill="#cbd5e1" font-size="18">EN: 210  ·  ES: 74  ·  PT: 42  ·  HI: 31  ·  ZH: 24  ·  AR: 16  ·  TH: 15</text>

      <rect x="388" y="904" width="832" height="220" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="416" y="948" fill="#64748b" font-size="18">Paste emails to invite (comma or newline separated)…</text>
      <text x="416" y="992" fill="#e2e8f0" font-size="20">claire@vancefamily.com, sofia@harbor.mx, kenji@tokyo.jp</text>

      <rect x="388" y="1152" width="332" height="58" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="554" y="1188" fill="#e2e8f0" font-size="19" font-weight="600" text-anchor="middle">Invite Language: ES ▾</text>
      <rect x="742" y="1152" width="478" height="58" rx="14" fill="url(#emeraldGrad)"/>
      <text x="981" y="1188" fill="#022c22" font-size="20" font-weight="800" text-anchor="middle">Send Opt-In Invites</text>

      <rect x="388" y="1240" width="832" height="122" rx="16" fill="#052e2b" fill-opacity="0.45" stroke="#10b981" stroke-opacity="0.45" stroke-width="1.5"/>
      <text x="416" y="1284" fill="#6ee7b7" font-size="19" font-weight="800">1-Tap WhatsApp / Private Facebook Announcement Ready</text>
      <text x="416" y="1324" fill="#d1fae5" font-size="17">“Episode 2 of The Glass Ledger is now live in 7 languages! Watch here →”</text>

      <!-- Bottom-Right: Episode Distribution Matrix (x=1292..2500, y=724..1396) -->
      <rect x="1292" y="724" width="1208" height="672" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1332" y="778" fill="#fbbf24" font-size="18" font-weight="700" letter-spacing="1.4">EPISODE DISTRIBUTION MATRIX</text>
      <text x="1332" y="822" fill="#ffffff" font-size="28" font-weight="800">Package Copy · Zero-Login Client Handoff · Notify</text>

      ${eps
        .map((ep, idx) => {
          const y = 860 + idx * 124
          return `
          <rect x="1332" y="${y}" width="1128" height="106" rx="16" fill="#020617" stroke="#1e293b" stroke-width="2"/>
          <text x="1360" y="${y + 42}" fill="#ffffff" font-size="22" font-weight="800">${ep.code} · ${esc(ep.title)}</text>
          <text x="1360" y="${y + 78}" fill="#94a3b8" font-size="17">${ep.yt}   ·   ${ep.pack}   ·   ${ep.notif}</text>

          <rect x="1876" y="${y + 28}" width="180" height="48" rx="10" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
          <text x="1966" y="${y + 58}" fill="#e2e8f0" font-size="16" font-weight="700" text-anchor="middle">Package Copy</text>

          <rect x="2070" y="${y + 28}" width="210" height="48" rx="10" fill="#0f2942" stroke="#22d3ee" stroke-width="1.5"/>
          <text x="2175" y="${y + 58}" fill="#67e8f9" font-size="16" font-weight="700" text-anchor="middle">Client Publish Link</text>

          <rect x="2294" y="${y + 28}" width="144" height="48" rx="10" fill="#052e2b" stroke="#10b981" stroke-width="1.5"/>
          <text x="2366" y="${y + 58}" fill="#6ee7b7" font-size="16" font-weight="700" text-anchor="middle">Notify</text>
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 9. Producer & Team — Team & Seats + 15-Locale Intake Auto-Routing
// ---------------------------------------------------------------------------
function svgProducerTeamRouting() {
  const members = [
    { email: 'elena@harborfilms.co', role: 'Project Manager', status: 'Active', scope: 'All Projects & Series', burn: '3,420 / 6,000 cr' },
    { email: 'devon@harborfilms.co', role: 'Project Manager', status: 'Active', scope: '4 Projects · 1 Series', burn: '1,890 / 4,000 cr' },
    { email: 'sara.qa@harborfilms.co', role: 'QA Reviewer', status: 'Active', scope: 'All Projects', burn: '0 / 0 cr (Locked)' },
    { email: 'kenji@harborfilms.co', role: 'Workspace Admin', status: 'Invited', scope: 'All Access', burn: '0 / 8,000 cr' },
  ]
  const locales = [
    ['Default Fallback', 'Brian Anderson (Owner)'],
    ['EN · English', 'Devon K. (PM)'],
    ['ES · Español', 'Elena Morales (PM)'],
    ['PT · Português', 'Elena Morales (PM)'],
    ['JA · 日本語', 'Kenji T. (Admin)'],
    ['ZH · 中文 / HI · हिन्दी', 'Brian Anderson (Owner)'],
  ]
  return studioShell({
    routeLabel: '/dashboard/producer?tab=team',
    activeNav: 'Producer & Team',
    bodySvg: `
      <text x="348" y="180" fill="#ffffff" font-size="38" font-weight="800">Producer &amp; Team — Seat Governance &amp; 15-Locale Auto-Routing</text>
      <text x="348" y="216" fill="#94a3b8" font-size="20">Invite Admins, PMs, and 0-credit QA Reviewers with strict monthly credit caps and automatic language routing.</text>

      <!-- Top: Studio Team Roster (x=348..2500, y=248..696) -->
      <rect x="348" y="248" width="2152" height="448" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="302" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">STUDIO TEAM ROSTER · 4 / 10 SEATS ACTIVE</text>

      ${members
        .map((m, idx) => {
          const y = 332 + idx * 86
          return `
          <rect x="384" y="${y}" width="2080" height="72" rx="14" fill="#020617" stroke="#1e293b" stroke-width="1.5"/>
          <text x="412" y="${y + 44}" fill="#ffffff" font-size="21" font-weight="700">${m.email}</text>
          <rect x="860" y="${y + 16}" width="220" height="40" rx="10" fill="${m.role === 'QA Reviewer' ? '#1e293b' : '#0f2942'}" stroke="${m.role === 'QA Reviewer' ? '#64748b' : '#22d3ee'}" stroke-width="1.5"/>
          <text x="970" y="${y + 43}" fill="#e2e8f0" font-size="17" font-weight="700" text-anchor="middle">${m.role}</text>
          <text x="1124" y="${y + 44}" fill="${m.status === 'Active' ? '#34d399' : '#fbbf24'}" font-size="18" font-weight="700">${m.status}</text>
          <text x="1280" y="${y + 44}" fill="#94a3b8" font-size="18">${m.scope}</text>
          <text x="1676" y="${y + 44}" fill="#cbd5e1" font-size="19" font-weight="700">${m.burn}</text>
          <rect x="2066" y="${y + 16}" width="176" height="40" rx="10" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
          <text x="2154" y="${y + 42}" fill="#cbd5e1" font-size="16" font-weight="700" text-anchor="middle">${m.status === 'Invited' ? 'Copy / Resend' : 'Edit Scope'}</text>
          <rect x="2262" y="${y + 16}" width="170" height="40" rx="10" fill="#2a0a0a" stroke="#ef4444" stroke-opacity="0.6" stroke-width="1.5"/>
          <text x="2347" y="${y + 42}" fill="#fca5a5" font-size="16" font-weight="700" text-anchor="middle">Revoke</text>
          `
        })
        .join('')}

      <!-- Bottom-Left: 15-Locale Intake Auto-Routing (x=348..1400, y=732..1396) -->
      <rect x="348" y="732" width="1052" height="664" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="788" fill="#34d399" font-size="18" font-weight="700" letter-spacing="1.4">15-LOCALE CLIENT INTAKE AUTO-ROUTING</text>
      <text x="388" y="830" fill="#ffffff" font-size="28" font-weight="800">Route Native-Language Client Orders Automatically</text>

      ${locales
        .map(([loc, pm], i) => {
          const y = 864 + i * 70
          return `
          <rect x="388" y="${y}" width="972" height="58" rx="12" fill="#020617" stroke="#1e293b" stroke-width="1.5"/>
          <text x="416" y="${y + 36}" fill="#e2e8f0" font-size="19" font-weight="700">${esc(loc)}</text>
          <rect x="860" y="${y + 8}" width="480" height="42" rx="10" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
          <text x="884" y="${y + 36}" fill="#67e8f9" font-size="18" font-weight="600">${esc(pm)} ▾</text>
          `
        })
        .join('')}

      <rect x="388" y="1308" width="320" height="58" rx="14" fill="url(#emeraldGrad)"/>
      <text x="548" y="1344" fill="#022c22" font-size="20" font-weight="800" text-anchor="middle">Save Locale Routing</text>

      <!-- Bottom-Right: Invite & Granular Delegation (x=1432..2500, y=732..1396) -->
      <rect x="1432" y="732" width="1068" height="664" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1472" y="788" fill="#a78bfa" font-size="18" font-weight="700" letter-spacing="1.4">INVITE &amp; SCOPED DELEGATION</text>
      <text x="1472" y="830" fill="#ffffff" font-size="28" font-weight="800">Add Team Member with Credit Cap</text>

      <rect x="1472" y="864" width="988" height="68" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="1500" y="906" fill="#e2e8f0" font-size="20">maria.producer@harborfilms.co</text>

      <rect x="1472" y="952" width="560" height="68" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="1500" y="994" fill="#67e8f9" font-size="19" font-weight="700">Role: Project Manager (No Delete) ▾</text>

      <rect x="2052" y="952" width="408" height="68" rx="14" fill="#020617" stroke="#10b981" stroke-width="2"/>
      <text x="2080" y="994" fill="#6ee7b7" font-size="19" font-weight="700">Monthly Cap: 4,000 cr</text>

      <text x="1472" y="1066" fill="#cbd5e1" font-size="19" font-weight="700">Delegated Projects &amp; Series Pills (Click to Toggle)</text>
      ${['✓ Vance Memoir', '✓ Malibu Villa Tour', '✓ The Glass Ledger (Series)', '+ Solar Training', '+ Kyoto Tea']
        .map((p, i) => {
          const col = i % 2
          const row = Math.floor(i / 2)
          const x = 1472 + col * 498
          const y = 1090 + row * 64
          const on = p.startsWith('✓')
          return `
          <rect x="${x}" y="${y}" width="478" height="50" rx="12" fill="${on ? '#0f2942' : '#020617'}" stroke="${on ? '#22d3ee' : '#334155'}" stroke-width="1.5"/>
          <text x="${x + 22}" y="${y + 32}" fill="${on ? '#ecfeff' : '#94a3b8'}" font-size="18" font-weight="700">${esc(p)}</text>
          `
        })
        .join('')}

      <rect x="1472" y="1308" width="420" height="58" rx="14" fill="url(#cyanGrad)"/>
      <text x="1682" y="1344" fill="#ffffff" font-size="20" font-weight="800" text-anchor="middle">Invite / Update Team Member</text>
    `,
  })
}

// ---------------------------------------------------------------------------
// 10. Producer & Team — Continuity Upload Portal & EXIF Quarantine
// ---------------------------------------------------------------------------
function svgProducerQuarantine() {
  const uploads = [
    { img: IMG.elara, slot: 'CHARACTER · Claire (1974)', badge: 'EXIF GPS Stripped · Clean', status: 'Ready to Promote', ok: true },
    { img: IMG.marcus, slot: 'CHARACTER · Arthur (1989)', badge: 'EXIF GPS Stripped · Clean', status: 'Ready to Promote', ok: true },
    { img: IMG.vault, slot: 'LOCATION · Harbor Woodshop', badge: 'EXIF GPS Stripped · Clean', status: 'Promoted ✓', ok: true },
    { img: IMG.key, slot: 'PROP · Grandfather Pocket Watch', badge: 'EXIF GPS Stripped · Pending', status: 'Reviewing', ok: false },
  ]
  return studioShell({
    routeLabel: '/dashboard/producer?tab=continuity',
    activeNav: 'Producer & Team',
    bodySvg: `
      <text x="348" y="180" fill="#ffffff" font-size="38" font-weight="800">Client Continuity Upload Portal &amp; EXIF Quarantine</text>
      <text x="348" y="216" fill="#94a3b8" font-size="20">Collect client photos safely via zero-login vault links — GPS metadata is stripped automatically before promotion.</text>

      <!-- Top: Shared Continuity Vault Generator (x=348..2500, y=248..524) -->
      <rect x="348" y="248" width="2152" height="276" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="302" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">SHARED CONTINUITY UPLOAD PORTAL GENERATOR</text>

      <rect x="388" y="328" width="540" height="64" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="414" y="368" fill="#f8fafc" font-size="19" font-weight="600">Project: Vance Family Legacy Memoir ▾</text>

      <rect x="948" y="328" width="440" height="64" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="974" y="368" fill="#67e8f9" font-size="19" font-family="monospace">vault/vance-family-2026</text>

      <rect x="1408" y="328" width="260" height="64" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="1434" y="368" fill="#e2e8f0" font-size="19">Locale: EN (14) ▾</text>

      <rect x="1688" y="328" width="220" height="64" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="1714" y="368" fill="#e2e8f0" font-size="19">Rounds: 3</text>

      <rect x="1928" y="328" width="320" height="64" rx="14" fill="url(#cyanGrad)"/>
      <text x="2088" y="368" fill="#ffffff" font-size="20" font-weight="800" text-anchor="middle">Create Portal Link</text>

      <rect x="2268" y="328" width="192" height="64" rx="14" fill="#020617" stroke="#475569" stroke-width="2"/>
      <text x="2364" y="368" fill="#cbd5e1" font-size="19" font-weight="700" text-anchor="middle">↻ Refresh</text>

      <rect x="388" y="420" width="2072" height="72" rx="14" fill="#020617" stroke="#10b981" stroke-opacity="0.55" stroke-width="2"/>
      <text x="418" y="464" fill="#6ee7b7" font-size="20" font-family="monospace">https://sceneflowai.studio/share/continuity/vance-family-2026  ·  Zero-Login Client Upload Active</text>
      <rect x="2264" y="434" width="176" height="44" rx="10" fill="#052e2b" stroke="#10b981" stroke-width="1.5"/>
      <text x="2352" y="463" fill="#ecfdf5" font-size="17" font-weight="700" text-anchor="middle">Copy Link</text>

      <!-- Middle: Quarantine Staging Review Grid (x=348..2500, y=556..1180) -->
      <rect x="348" y="556" width="2152" height="624" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="612" fill="#ffffff" font-size="28" font-weight="800">Quarantine Staging Queue (4 Staged Client Uploads)</text>
      <text x="388" y="648" fill="#94a3b8" font-size="19">All raw uploads remain isolated until verified clean and explicitly promoted to the Project Continuity Library.</text>

      ${uploads
        .map((u, i) => {
          const x = 388 + i * 524
          return `
          <rect x="${x}" y="680" width="500" height="468" rx="20" fill="#020617" stroke="${u.ok ? '#10b981' : '#f59e0b'}" stroke-opacity="0.55" stroke-width="2"/>
          <clipPath id="qimg${i}"><rect x="${x + 16}" y="696" width="468" height="248" rx="14"/></clipPath>
          <image href="${u.img}" x="${x + 16}" y="696" width="468" height="248" preserveAspectRatio="xMidYMid slice" clip-path="url(#qimg${i})"/>
          <rect x="${x + 28}" y="710" width="286" height="36" rx="18" fill="#052e2b" fill-opacity="0.92" stroke="#10b981" stroke-width="1.5"/>
          <text x="${x + 171}" y="734" fill="#6ee7b7" font-size="15" font-weight="700" text-anchor="middle">✓ ${u.badge}</text>
          <text x="${x + 24}" y="990" fill="#38bdf8" font-size="16" font-weight="700">${esc(u.slot)}</text>
          <text x="${x + 24}" y="1028" fill="#e2e8f0" font-size="19" font-weight="700">Status: ${esc(u.status)}</text>
          <rect x="${x + 24}" y="1062" width="452" height="58" rx="14" fill="${u.status.includes('Promoted') ? '#052e2b' : 'url(#emeraldGrad)'}" stroke="${u.status.includes('Promoted') ? '#10b981' : 'none'}" stroke-width="1.5"/>
          <text x="${x + 250}" y="1098" fill="${u.status.includes('Promoted') ? '#6ee7b7' : '#022c22'}" font-size="19" font-weight="800" text-anchor="middle">${u.status.includes('Promoted') ? '✓ Promoted to Continuity' : 'Promote to Continuity →'}</text>
          `
        })
        .join('')}

      <!-- Bottom: Promote & Post-Delivery Purge Bar (x=348..2500, y=1212..1396) -->
      <rect x="348" y="1212" width="2152" height="184" rx="24" fill="#1f0d14" stroke="#f43f5e" stroke-opacity="0.5" stroke-width="2"/>
      <text x="392" y="1276" fill="#fecdd3" font-size="26" font-weight="800">Post-Delivery Client Privacy Hygiene</text>
      <text x="392" y="1316" fill="#fda4af" font-size="20">Once final masters are delivered, purge raw quarantined client photos in one click while keeping approved studio assets intact.</text>
      <rect x="1952" y="1264" width="504" height="74" rx="16" fill="#be123c"/>
      <text x="2204" y="1309" fill="#ffffff" font-size="21" font-weight="800" text-anchor="middle">Purge Raw Client Uploads After Delivery</text>
    `,
  })
}

// ---------------------------------------------------------------------------
// 11. Producer & Team — White-Label Brand Identity & Live Portal Preview
// ---------------------------------------------------------------------------
function svgProducerBrandLegal() {
  return studioShell({
    routeLabel: '/dashboard/producer?tab=brand',
    activeNav: 'Producer & Team',
    bodySvg: `
      <text x="348" y="180" fill="#ffffff" font-size="38" font-weight="800">White-Label Brand Identity &amp; Commercial Producer Addendum</text>
      <text x="348" y="216" fill="#94a3b8" font-size="20">Customize every pixel clients see across intake portals, blueprint shares, and screening links.</text>

      <!-- Left Form (x=348..1480, y=252..1396) -->
      <rect x="348" y="252" width="1132" height="1144" rx="26" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="308" fill="#34d399" font-size="18" font-weight="700" letter-spacing="1.4">BRAND IDENTITY &amp; LEGAL GUARDRAILS</text>

      <rect x="388" y="336" width="1052" height="110" rx="16" fill="#052e2b" fill-opacity="0.5" stroke="#10b981" stroke-width="2"/>
      <text x="420" y="382" fill="#ecfdf5" font-size="22" font-weight="800">☑ Commercial Producer &amp; Zero-Privity Addendum Accepted (v2.1)</text>
      <text x="420" y="420" fill="#a7f3d0" font-size="18">Clients contract directly with your studio · /terms#commercial-producer-addendum</text>

      ${[
        ['Studio / Agency Brand Name', 'Harbor Legacy Films'],
        ['Brand Logo URL (HTTPS)', 'https://cdn.harborlegacy.co/brand/mark-light.svg'],
        ['Client Support Email', 'concierge@harborlegacy.co'],
        ['Custom Client Terms & Refund Policy URL', 'https://harborlegacy.co/client-terms'],
      ]
        .map(([lbl, val], i) => {
          const y = 474 + i * 116
          return `
          <text x="388" y="${y + 24}" fill="#94a3b8" font-size="18" font-weight="600">${lbl}</text>
          <rect x="388" y="${y + 36}" width="1052" height="62" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
          <text x="414" y="${y + 75}" fill="#f8fafc" font-size="21" font-weight="600">${val}</text>
          `
        })
        .join('')}

      <!-- Accent + Hide Branding + Guardrails -->
      <rect x="388" y="952" width="332" height="96" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="414" y="986" fill="#94a3b8" font-size="16">Brand Accent Hex</text>
      <rect x="414" y="1000" width="34" height="30" rx="8" fill="#10b981"/>
      <text x="462" y="1024" fill="#ffffff" font-size="22" font-family="monospace" font-weight="700">#10B981</text>

      <rect x="742" y="952" width="336" height="96" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="768" y="986" fill="#94a3b8" font-size="16">Default Revision Rounds</text>
      <text x="768" y="1024" fill="#ffffff" font-size="24" font-weight="800">3 Included Rounds</text>

      <rect x="1100" y="952" width="340" height="96" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="1126" y="986" fill="#94a3b8" font-size="16">Daily Public Credit Cap</text>
      <text x="1126" y="1024" fill="#38bdf8" font-size="24" font-weight="800">2,500 cr / day</text>

      <rect x="388" y="1076" width="1052" height="78" rx="16" fill="#0b2540" stroke="#22d3ee" stroke-width="2"/>
      <text x="420" y="1124" fill="#ecfeff" font-size="22" font-weight="800">☑ Hide SceneFlow Branding (100% White-Label Portals Active)</text>

      <rect x="388" y="1286" width="440" height="68" rx="16" fill="url(#emeraldGrad)"/>
      <text x="608" y="1329" fill="#022c22" font-size="22" font-weight="800" text-anchor="middle">Save Brand Profile &amp; Addendum</text>

      <!-- Right: Live Client Portal Header Preview (x=1516..2500, y=252..1396) -->
      <rect x="1516" y="252" width="984" height="1144" rx="26" fill="#0f172a" stroke="#10b981" stroke-opacity="0.55" stroke-width="2"/>
      <text x="1558" y="308" fill="#6ee7b7" font-size="18" font-weight="700" letter-spacing="1.4">LIVE CLIENT PORTAL HEADER PREVIEW</text>
      <text x="1558" y="348" fill="#ffffff" font-size="28" font-weight="800">What Your Clients See</text>

      <!-- Mock Client Portal Browser Frame -->
      <rect x="1558" y="388" width="900" height="948" rx="22" fill="#020617" stroke="#334155" stroke-width="2"/>
      <rect x="1558" y="388" width="900" height="10" rx="5" fill="#10b981"/>

      <!-- Portal Header -->
      <rect x="1558" y="398" width="900" height="128" fill="#091324"/>
      <rect x="1592" y="426" width="72" height="72" rx="18" fill="#10b981"/>
      <text x="1628" y="474" fill="#022c22" font-size="30" font-weight="900" text-anchor="middle">HL</text>
      <text x="1688" y="458" fill="#ffffff" font-size="28" font-weight="800">Harbor Legacy Films</text>
      <text x="1688" y="492" fill="#94a3b8" font-size="19">concierge@harborlegacy.co  ·  3 Revisions Included</text>
      <rect x="2196" y="440" width="232" height="44" rx="22" fill="#052e2b" stroke="#10b981" stroke-width="1.5"/>
      <text x="2312" y="468" fill="#6ee7b7" font-size="17" font-weight="700" text-anchor="middle">100% White-Label</text>

      <!-- Preview Body -->
      <clipPath id="brandPrev"><rect x="1596" y="564" width="824" height="412" rx="18"/></clipPath>
      <image href="${IMG.twoshot}" x="1596" y="564" width="824" height="412" preserveAspectRatio="xMidYMid slice" clip-path="url(#brandPrev)"/>
      <text x="1596" y="1032" fill="#ffffff" font-size="30" font-weight="800">Vance Family Legacy Memoir</text>
      <text x="1596" y="1072" fill="#94a3b8" font-size="20">Zero SceneFlow logos · Custom accent color · Direct studio support</text>
      <rect x="1596" y="1116" width="824" height="124" rx="16" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1628" y="1164" fill="#6ee7b7" font-size="20" font-weight="700">Applies Automatically Across:</text>
      <text x="1628" y="1204" fill="#cbd5e1" font-size="19">Client Intake Portals · Blueprint Share Links · Continuity Vaults · Screening Rooms</text>
    `,
  })
}

// ---------------------------------------------------------------------------
// 12. Producer & Team — Clients & Agency Ops (/dashboard/clients — 4 Tabs)
// ---------------------------------------------------------------------------
function svgProducerClientsOps() {
  const kpis = [
    { label: 'Clients', val: '14', sub: '26 total projects', color: '#38bdf8' },
    { label: 'SLA Alerts', val: '2', sub: '1 overdue · 1 idle >48h', color: '#f59e0b' },
    { label: 'Client Revenue', val: '$34,850', sub: '19,420 cr burned', color: '#34d399' },
    { label: 'Active PM Team', val: '4 PMs', sub: '0 unassigned orders', color: '#a78bfa' },
    { label: 'Vault Storage', val: '41%', sub: '12.4 GB reclaimable', color: '#fb7185' },
  ]
  const clients = [
    ['Claire Vance', 'EN · Video Memoir', '2 Active · 1 Delivered', '$3,700', '78% GM', 'On Track'],
    ['Pacific Luxury Realty', 'EN · Real Estate Tour', '3 Active · 2 Delivered', '$6,400', '82% GM', 'Due Soon'],
    ['MedCore Global', 'PT · Training Series', '1 Active · 4 Delivered', '$12,500', '74% GM', 'On Track'],
  ]
  const funnel = [
    ['Sofia Martinez', 'Approved — Ready to Quote', '2/3 Rev · 4 Notes', '$29 Pass', 'Send Nudge'],
    ['Apex Dental Group', 'Rounds Exhausted', '3/3 Rev · +1 Pack', '$58 Pass', '+3 Iterations'],
    ['Crest Estates', 'Active Self-Serve', '1/3 Rev · 2 Notes', '$29 Pass', 'Open Studio'],
  ]
  return studioShell({
    routeLabel: '/dashboard/clients · Agency Operations',
    activeNav: 'Producer & Team',
    bodySvg: `
      <text x="348" y="176" fill="#ffffff" font-size="36" font-weight="800">Clients &amp; Agency Operations</text>
      <rect x="1956" y="138" width="248" height="50" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="2080" y="170" fill="#cbd5e1" font-size="18" font-weight="700" text-anchor="middle">Projects &amp; Kanban</text>
      <rect x="2224" y="138" width="276" height="50" rx="14" fill="url(#cyanGrad)"/>
      <text x="2362" y="170" fill="#ffffff" font-size="18" font-weight="800" text-anchor="middle">Producer &amp; Team</text>

      <!-- 5 Agency KPIs (y=212..360) -->
      ${kpis
        .map((k, i) => {
          const x = 348 + i * 434
          return `
          <rect x="${x}" y="212" width="414" height="146" rx="20" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
          <text x="${x + 24}" y="254" fill="#94a3b8" font-size="18" font-weight="600">${k.label}</text>
          <text x="${x + 24}" y="308" fill="${k.color}" font-size="38" font-weight="800">${k.val}</text>
          <text x="${x + 24}" y="340" fill="#64748b" font-size="16">${k.sub}</text>
          `
        })
        .join('')}

      <!-- Top-Left: Client CRM Directory (x=348..1400, y=388..896) -->
      <rect x="348" y="388" width="1052" height="508" rx="24" fill="#0f172a" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="2"/>
      <text x="384" y="440" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.3">TAB 1 · CLIENT CRM DIRECTORY</text>
      <text x="384" y="482" fill="#ffffff" font-size="26" font-weight="800">Expandable Accounts, Margins &amp; Vault Links</text>
      ${clients
        .map(([name, meta, cnt, rev, gm, sla], i) => {
          const y = 516 + i * 116
          return `
          <rect x="384" y="${y}" width="980" height="98" rx="16" fill="#020617" stroke="#1e293b" stroke-width="2"/>
          <text x="412" y="${y + 42}" fill="#ffffff" font-size="22" font-weight="800">${name}</text>
          <text x="412" y="${y + 74}" fill="#94a3b8" font-size="17">${meta} · ${cnt}</text>
          <text x="976" y="${y + 42}" fill="#34d399" font-size="22" font-weight="800">${rev}</text>
          <text x="976" y="${y + 74}" fill="#6ee7b7" font-size="17">${gm}</text>
          <rect x="1146" y="${y + 26}" width="194" height="46" rx="10" fill="#0f2942" stroke="#22d3ee" stroke-width="1.5"/>
          <text x="1243" y="${y + 56}" fill="#67e8f9" font-size="16" font-weight="700" text-anchor="middle">Vault Link ↗</text>
          `
        })
        .join('')}

      <!-- Top-Right: Blueprint Funnel (x=1432..2500, y=388..896) -->
      <rect x="1432" y="388" width="1068" height="508" rx="24" fill="#0f172a" stroke="#a78bfa" stroke-opacity="0.45" stroke-width="2"/>
      <text x="1468" y="440" fill="#a78bfa" font-size="18" font-weight="700" letter-spacing="1.3">TAB 2 · SELF-SERVE BLUEPRINT FUNNEL</text>
      <text x="1468" y="482" fill="#ffffff" font-size="26" font-weight="800">Leads, Automated Pass Revenue &amp; 1-Click Nudge</text>
      ${funnel
        .map(([lead, st, rev, pass, cta], i) => {
          const y = 516 + i * 116
          return `
          <rect x="1468" y="${y}" width="996" height="98" rx="16" fill="#020617" stroke="#1e293b" stroke-width="2"/>
          <text x="1496" y="${y + 42}" fill="#ffffff" font-size="22" font-weight="800">${lead}</text>
          <text x="1496" y="${y + 74}" fill="#c4b5fd" font-size="17">${st} · ${rev} · ${pass}</text>
          <rect x="2236" y="${y + 26}" width="204" height="46" rx="10" fill="url(#violetGrad)"/>
          <text x="2338" y="${y + 56}" fill="#ffffff" font-size="16" font-weight="800" text-anchor="middle">${cta}</text>
          `
        })
        .join('')}

      <!-- Bottom: PM Scorecard + Storage Hygiene (x=348..2500, y=928..1396) -->
      <rect x="348" y="928" width="1180" height="468" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="384" y="982" fill="#34d399" font-size="18" font-weight="700" letter-spacing="1.3">TAB 3 · PM WORKLOAD &amp; MARGIN SCORECARD</text>
      ${[
        ['Elena Morales (PM)', '4 Active · 9 Done · 0 Overdue', '57% Credit Burn · 79% GM · 3.2d Avg'],
        ['Devon K. (PM)', '3 Active · 6 Done · 1 Due Soon', '47% Credit Burn · 81% GM · 2.8d Avg'],
        ['Brian Anderson (Owner)', '2 Active · 11 Done · 0 Overdue', '34% Credit Burn · 84% GM · 2.1d Avg'],
      ]
        .map(([pm, a, b], i) => {
          const y = 1016 + i * 114
          return `
          <rect x="384" y="${y}" width="1108" height="96" rx="16" fill="#020617" stroke="#1e293b" stroke-width="1.5"/>
          <text x="412" y="${y + 42}" fill="#ffffff" font-size="21" font-weight="700">${pm}</text>
          <text x="412" y="${y + 74}" fill="#94a3b8" font-size="17">${a}</text>
          <text x="1464" y="${y + 58}" fill="#6ee7b7" font-size="19" font-weight="700" text-anchor="end">${b}</text>
          `
        })
        .join('')}

      <rect x="1560" y="928" width="940" height="468" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1596" y="982" fill="#fb7185" font-size="18" font-weight="700" letter-spacing="1.3">TAB 4 · STORAGE HYGIENE &amp; DRAFT PURGE</text>
      <text x="1596" y="1028" fill="#ffffff" font-size="26" font-weight="800">12.4 GB Reclaimable Across Draft Takes</text>
      <rect x="1596" y="1052" width="868" height="16" rx="8" fill="#1e293b"/>
      <rect x="1596" y="1052" width="356" height="16" rx="8" fill="url(#amberGrad)"/>
      ${[
        ['Harrington Tribute (Delivered)', '4.8 GB draft takes + raw uploads'],
        ['BioLab Safety Series (Delivered)', '5.1 GB draft takes + raw uploads'],
      ]
        .map(([p, sz], i) => {
          const y = 1100 + i * 130
          return `
          <rect x="1596" y="${y}" width="868" height="110" rx="16" fill="#020617" stroke="#1e293b" stroke-width="1.5"/>
          <text x="1624" y="${y + 44}" fill="#ffffff" font-size="20" font-weight="700">${p}</text>
          <text x="1624" y="${y + 78}" fill="#94a3b8" font-size="17">${sz}</text>
          <rect x="2060" y="${y + 30}" width="180" height="48" rx="10" fill="#0f172a" stroke="#f59e0b" stroke-width="1.5"/>
          <text x="2150" y="${y + 60}" fill="#fde68a" font-size="16" font-weight="700" text-anchor="middle">Purge Drafts</text>
          <rect x="2254" y="${y + 30}" width="190" height="48" rx="10" fill="#450a0a" stroke="#ef4444" stroke-width="1.5"/>
          <text x="2349" y="${y + 60}" fill="#fca5a5" font-size="16" font-weight="700" text-anchor="middle">Archive &amp; Purge</text>
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 13. Producer & Team — White-Label Property Tours Studio
// ---------------------------------------------------------------------------
function svgProducerPropertyTours() {
  const walls = [
    { label: 'North Anchor', img: IMG.propN },
    { label: 'East Wall', img: IMG.propE },
    { label: 'South Wall', img: IMG.propS },
    { label: 'West Wall', img: IMG.propW },
  ]
  return studioShell({
    routeLabel: '/dashboard/property-tours/malibu-coastal-villa',
    activeNav: 'Producer & Team',
    bodySvg: `
      <!-- Header + Quota + Publish (y=134..220) -->
      <text x="348" y="180" fill="#ffffff" font-size="36" font-weight="800">Malibu Coastal Residence — Property Tour Studio</text>
      <text x="348" y="214" fill="#94a3b8" font-size="19">Active Hosting Slots: 3 / 10  ·  2,480 Buyer Views  ·  42 Captured Leads  ·  $8,950,000 USD</text>

      <rect x="1844" y="142" width="210" height="52" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="1949" y="175" fill="#e2e8f0" font-size="18" font-weight="700" text-anchor="middle">Preview Live ↗</text>
      <rect x="2070" y="142" width="210" height="52" rx="14" fill="#0f172a" stroke="#22d3ee" stroke-width="2"/>
      <text x="2175" y="175" fill="#67e8f9" font-size="18" font-weight="700" text-anchor="middle">Share &amp; Embed</text>
      <rect x="2296" y="142" width="204" height="52" rx="14" fill="url(#emeraldGrad)"/>
      <text x="2398" y="175" fill="#022c22" font-size="18" font-weight="800" text-anchor="middle">Published ✓</text>

      <!-- Left: Rooms & N/E/S/W Cross-Angle Generator (x=348..1468, y=244..880) -->
      <rect x="348" y="244" width="1120" height="636" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="384" y="294" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">ROOMS &amp; CROSS-ANGLE LOCKED N/E/S/W GENERATOR</text>
      <text x="384" y="332" fill="#ffffff" font-size="25" font-weight="800">Great Room · 4 Cardinal Walls Locked (Pro 2K × 4 = 48 cr)</text>

      ${walls
        .map((w, i) => {
          const x = 384 + i * 268
          return `
          <clipPath id="wall${i}"><rect x="${x}" y="356" width="250" height="194" rx="14"/></clipPath>
          <image href="${w.img}" x="${x}" y="356" width="250" height="194" preserveAspectRatio="xMidYMid slice" clip-path="url(#wall${i})"/>
          <rect x="${x}" y="356" width="250" height="194" rx="14" fill="none" stroke="${i === 0 ? '#22d3ee' : '#334155'}" stroke-width="2"/>
          <rect x="${x + 12}" y="504" width="226" height="34" rx="8" fill="#020617" fill-opacity="0.86"/>
          <text x="${x + 125}" y="527" fill="#ecfeff" font-size="15" font-weight="700" text-anchor="middle">☑ ${w.label}</text>
          `
        })
        .join('')}

      <text x="384" y="598" fill="#94a3b8" font-size="18" font-weight="700">DESIGN STYLE: Coastal Modern ✓ · Japandi · Warm Minimalist · Mediterranean</text>
      <text x="384" y="636" fill="#94a3b8" font-size="18" font-weight="700">LIGHTING MOOD: Daylight · Golden Hour ✓ · Twilight    |    STAGING: Family Living ✓ · Cocktail</text>

      <rect x="384" y="668" width="1048" height="66" rx="14" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="412" y="709" fill="#cbd5e1" font-size="19">Architectural Directive: Preserve white oak ceiling beams and ocean sightline…</text>

      <rect x="384" y="762" width="540" height="72" rx="16" fill="url(#cyanGrad)"/>
      <text x="654" y="806" fill="#ffffff" font-size="21" font-weight="800" text-anchor="middle">Generate 4-Wall Locked Perspectives →</text>
      <text x="954" y="806" fill="#6ee7b7" font-size="19" font-weight="700">Live Rate Card: 48 credits</text>

      <!-- Right: Interactive Buyer Player & 360° Preview (x=1500..2500, y=244..880) -->
      <rect x="1500" y="244" width="1000" height="636" rx="24" fill="#0f172a" stroke="#10b981" stroke-opacity="0.5" stroke-width="2"/>
      <text x="1538" y="294" fill="#34d399" font-size="18" font-weight="700" letter-spacing="1.4">INTERACTIVE BUYER PLAYER &amp; 360° PREVIEW</text>
      <clipPath id="propPrev"><rect x="1538" y="316" width="924" height="454" rx="18"/></clipPath>
      <image href="${IMG.propKitchen}" x="1538" y="316" width="924" height="454" preserveAspectRatio="xMidYMid slice" clip-path="url(#propPrev)"/>
      <!-- Before/After Split Indicator -->
      <line x1="2000" y1="316" x2="2000" y2="770" stroke="#ffffff" stroke-width="3"/>
      <circle cx="2000" cy="542" r="24" fill="#020617" stroke="#ffffff" stroke-width="2.5"/>
      <text x="2000" y="550" fill="#ffffff" font-size="18" font-weight="800" text-anchor="middle">↔</text>

      <!-- AI Guide Presenter inset -->
      <clipPath id="guideAv"><circle cx="1612" cy="698" r="46"/></clipPath>
      <image href="${IMG.propAgent}" x="1566" y="652" width="92" height="92" preserveAspectRatio="xMidYMid slice" clip-path="url(#guideAv)"/>
      <circle cx="1612" cy="698" r="46" fill="none" stroke="#22d3ee" stroke-width="3"/>

      <rect x="1674" y="666" width="760" height="72" rx="14" fill="#020617" fill-opacity="0.88" stroke="#334155" stroke-width="1.5"/>
      <text x="1698" y="700" fill="#67e8f9" font-size="16" font-weight="700">AI PROPERTY GUIDE · MULTILINGUAL VOICE + CAPTIONS</text>
      <text x="1698" y="726" fill="#f8fafc" font-size="17">“Notice how the Coastal Modern kitchen remodel opens directly onto the ocean deck.”</text>

      <text x="1538" y="828" fill="#cbd5e1" font-size="19" font-weight="600">N/E/S/W Compass  ·  360° Room Mode  ·  Before/After Slider  ·  Auto-Tour  ·  Lead Drawer</text>

      <!-- Bottom: Brokerage Branding & Buyer Leads Analytics (x=348..2500, y=912..1396) -->
      <rect x="348" y="912" width="1020" height="484" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="384" y="966" fill="#a78bfa" font-size="18" font-weight="700" letter-spacing="1.4">BROKERAGE BRANDING &amp; MULTI-CURRENCY SPECS</text>
      <text x="384" y="1010" fill="#ffffff" font-size="26" font-weight="800">Pacific Luxury Estates · White-Label Active</text>
      <text x="384" y="1054" fill="#94a3b8" font-size="19">Advisor: Elena Vance · Direct Phone · WhatsApp · LINE · Disclosure Pill Enabled</text>
      <text x="384" y="1094" fill="#94a3b8" font-size="19">Currency: USD / THB / EUR / JPY / GBP / SGD / AED · 5 Bed · 6 Bath · 5,840 SqFt</text>
      <rect x="384" y="1132" width="948" height="118" rx="16" fill="#020617" stroke="#334155" stroke-width="2"/>
      <text x="412" y="1174" fill="#64748b" font-size="16">RESPONSIVE 16:9 BROKERAGE EMBED SNIPPET</text>
      <text x="412" y="1214" fill="#67e8f9" font-size="18" font-family="monospace">&lt;iframe src=&quot;https://sceneflowai.studio/tour/malibu-coastal?embed=1&quot; /&gt;</text>

      <rect x="1400" y="912" width="1100" height="484" rx="24" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="1438" y="966" fill="#fbbf24" font-size="18" font-weight="700" letter-spacing="1.4">BUYER LEADS &amp; TOUR ANALYTICS (42 LEADS)</text>
      <text x="1438" y="1010" fill="#34d399" font-size="28" font-weight="800">2,480 Views  ·  1.7% Lead Conversion  ·  186 cr Spent</text>
      ${[
        ['David Chen · david@chencap.com', 'Private Showing Request', 'Great Room · Coastal Modern'],
        ['Nadia Al-Mansoor · WhatsApp', 'Renovation Budget Inquiry', 'Kitchen Remodel · Golden Hour'],
        ['Marcus Sterling · +1 310-555-0192', 'Floorplan & Disclosure', 'Pool Twilight · 360° Mode'],
      ]
        .map(([buyer, type, room], i) => {
          const y = 1044 + i * 106
          return `
          <rect x="1438" y="${y}" width="1024" height="90" rx="14" fill="#020617" stroke="#1e293b" stroke-width="1.5"/>
          <text x="1466" y="${y + 38}" fill="#ffffff" font-size="20" font-weight="700">${buyer}</text>
          <text x="1466" y="${y + 70}" fill="#94a3b8" font-size="17">${room}</text>
          <rect x="2170" y="${y + 22}" width="266" height="44" rx="10" fill="#052e2b" stroke="#10b981" stroke-width="1.5"/>
          <text x="2303" y="${y + 50}" fill="#6ee7b7" font-size="16" font-weight="700" text-anchor="middle">${type}</text>
          `
        })
        .join('')}
    `,
  })
}

// ---------------------------------------------------------------------------
// 14. Screening Room — Cross-Project Analytics Hub, A/B Tests & QR Keepsake
// ---------------------------------------------------------------------------
function svgScreeningAnalyticsHub() {
  const emotions = [
    { label: 'Engaged', pct: 84, color: '#22d3ee' },
    { label: 'Happy', pct: 68, color: '#34d399' },
    { label: 'Surprised', pct: 46, color: '#a78bfa' },
    { label: 'Neutral', pct: 18, color: '#94a3b8' },
    { label: 'Confused', pct: 6, color: '#fbbf24' },
    { label: 'Bored', pct: 4, color: '#fb7185' },
  ]
  return studioShell({
    routeLabel: '/screening-room · Analytics Hub & QR Keepsake',
    activeNav: 'Projects',
    bodySvg: `
      <!-- Header + Project Filter + Share Screening (y=134..224) -->
      <text x="348" y="182" fill="#ffffff" font-size="38" font-weight="800">Screening Room Analytics Hub</text>
      <rect x="1496" y="142" width="380" height="54" rx="14" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="1686" y="176" fill="#e2e8f0" font-size="19" font-weight="600" text-anchor="middle">Project: All Productions ▾</text>

      <rect x="1896" y="142" width="300" height="54" rx="14" fill="#0f172a" stroke="#a78bfa" stroke-width="2"/>
      <text x="2046" y="176" fill="#ddd6fe" font-size="19" font-weight="700" text-anchor="middle">Run A/B Cut Test</text>

      <rect x="2216" y="142" width="284" height="54" rx="14" fill="url(#amberGrad)"/>
      <text x="2358" y="176" fill="#ffffff" font-size="19" font-weight="800" text-anchor="middle">+ Share Screening</text>

      <!-- 4 Engagement KPIs + Filter Tabs (y=236..430) -->
      ${[
        { label: 'Total Screenings', val: '19', sub: 'Pre-vis · Scenes · Premiere', color: '#38bdf8' },
        { label: 'Total Viewers', val: '1,284', sub: 'Across 9 languages', color: '#a78bfa' },
        { label: 'Avg. Completion', val: '88.4%', sub: '+14% vs industry avg', color: '#34d399' },
        { label: 'Avg. Watch Time', val: '7m 12s', sub: 'Of 8m 10s runtime', color: '#fbbf24' },
      ]
        .map((k, i) => {
          const x = 348 + i * 544
          return `
          <rect x="${x}" y="236" width="520" height="148" rx="20" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
          <text x="${x + 28}" y="278" fill="#94a3b8" font-size="18" font-weight="600">${k.label}</text>
          <text x="${x + 28}" y="336" fill="${k.color}" font-size="42" font-weight="800">${k.val}</text>
          <text x="${x + 28}" y="368" fill="#64748b" font-size="17">${k.sub}</text>
          `
        })
        .join('')}

      <!-- Left: 6-Emotion Audience Breakdown + A/B Test Split (x=348..1620, y=418..1396) -->
      <rect x="348" y="418" width="1272" height="978" rx="26" fill="#0f172a" stroke="#1e293b" stroke-width="2"/>
      <text x="388" y="472" fill="#38bdf8" font-size="18" font-weight="700" letter-spacing="1.4">AUDIENCE EMOTION BREAKDOWN &amp; ACCESS GOVERNANCE</text>
      <text x="388" y="516" fill="#ffffff" font-size="30" font-weight="800">Opt-In Biometric &amp; Behavioral Curves</text>

      ${emotions
        .map((e, i) => {
          const y = 556 + i * 74
          return `
          <text x="388" y="${y + 34}" fill="#e2e8f0" font-size="21" font-weight="700">${e.label}</text>
          <rect x="560" y="${y + 14}" width="880" height="24" rx="12" fill="#020617"/>
          <rect x="560" y="${y + 14}" width="${Math.round(8.8 * e.pct)}" height="24" rx="12" fill="${e.color}"/>
          <text x="1576" y="${y + 34}" fill="${e.color}" font-size="21" font-weight="800" text-anchor="end">${e.pct}%</text>
          `
        })
        .join('')}

      <!-- A/B Test Comparison Card -->
      <rect x="388" y="1028" width="1192" height="328" rx="20" fill="#020617" stroke="#818cf8" stroke-opacity="0.5" stroke-width="2"/>
      <text x="424" y="1078" fill="#c4b5fd" font-size="19" font-weight="800">A/B CUT TEST · OPENING HOOK COMPARISON (N=340 VIEWERS)</text>

      <rect x="424" y="1108" width="548" height="214" rx="16" fill="#0f172a" stroke="#10b981" stroke-width="2"/>
      <text x="454" y="1152" fill="#6ee7b7" font-size="22" font-weight="800">Cut A · Cold Open Vault (Winner)</text>
      <text x="454" y="1196" fill="#ffffff" font-size="36" font-weight="800">91.2% Completion</text>
      <text x="454" y="1238" fill="#94a3b8" font-size="18">Engaged: 89% · Drop-off at 0:30: only 3.1%</text>
      <text x="454" y="1282" fill="#6ee7b7" font-size="17">Access: Password Protected · Expiry: 14 days</text>

      <rect x="996" y="1108" width="548" height="214" rx="16" fill="#0f172a" stroke="#334155" stroke-width="2"/>
      <text x="1026" y="1152" fill="#cbd5e1" font-size="22" font-weight="800">Cut B · Narrated Prologue</text>
      <text x="1026" y="1196" fill="#e2e8f0" font-size="36" font-weight="800">79.4% Completion</text>
      <text x="1026" y="1238" fill="#94a3b8" font-size="18">Engaged: 74% · Drop-off at 0:30: 11.4%</text>
      <text x="1026" y="1282" fill="#94a3b8" font-size="17">Access: Invite-Only · Max Viewers: 200</text>

      <!-- Right: Printable 4×6 QR Keepsake Card Preview (x=1656..2500, y=418..1396) -->
      <rect x="1656" y="418" width="844" height="978" rx="26" fill="#0f172a" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="2"/>
      <text x="1696" y="472" fill="#fbbf24" font-size="18" font-weight="700" letter-spacing="1.4">PRINTABLE 4×6 QR KEEPSAKE CARD</text>
      <text x="1696" y="514" fill="#ffffff" font-size="28" font-weight="800">Living-Room &amp; Event Viewing</text>

      <!-- Simulated 4×6 Card -->
      <rect x="1744" y="548" width="668" height="714" rx="22" fill="#f8fafc"/>
      <clipPath id="qrHero"><rect x="1772" y="576" width="612" height="316" rx="14"/></clipPath>
      <image href="${IMG.twoshot}" x="1772" y="576" width="612" height="316" preserveAspectRatio="xMidYMid slice" clip-path="url(#qrHero)"/>
      <text x="2078" y="942" fill="#0f172a" font-size="30" font-weight="800" text-anchor="middle">Vance Family Legacy Memoir</text>
      <text x="2078" y="978" fill="#475569" font-size="18" text-anchor="middle">Scan to watch in 4K across 7 languages — no app required</text>

      <!-- Stylized Crisp QR Block -->
      <rect x="1986" y="1006" width="184" height="184" rx="14" fill="#0f172a"/>
      <rect x="2004" y="1024" width="48" height="48" rx="6" fill="#ffffff"/>
      <rect x="2016" y="1036" width="24" height="24" rx="3" fill="#0f172a"/>
      <rect x="2104" y="1024" width="48" height="48" rx="6" fill="#ffffff"/>
      <rect x="2116" y="1036" width="24" height="24" rx="3" fill="#0f172a"/>
      <rect x="2004" y="1124" width="48" height="48" rx="6" fill="#ffffff"/>
      <rect x="2016" y="1136" width="24" height="24" rx="3" fill="#0f172a"/>
      <rect x="2068" y="1084" width="26" height="26" rx="4" fill="#22d3ee"/>
      <rect x="2108" y="1102" width="44" height="18" rx="3" fill="#ffffff"/>
      <rect x="2108" y="1134" width="24" height="36" rx="3" fill="#ffffff"/>
      <rect x="2068" y="1134" width="24" height="36" rx="3" fill="#ffffff"/>

      <text x="2078" y="1234" fill="#64748b" font-size="16" font-weight="600" text-anchor="middle">Harbor Legacy Films  ·  1200×1800 Print Ready (300 DPI)</text>

      <!-- Print + Download Buttons -->
      <rect x="1744" y="1296" width="320" height="64" rx="14" fill="url(#amberGrad)"/>
      <text x="1904" y="1336" fill="#ffffff" font-size="20" font-weight="800" text-anchor="middle">Print 4×6 Card</text>
      <rect x="2092" y="1296" width="320" height="64" rx="14" fill="#020617" stroke="#475569" stroke-width="2"/>
      <text x="2252" y="1336" fill="#f8fafc" font-size="20" font-weight="700" text-anchor="middle">Download PNG</text>
    `,
  })
}

const TARGETS = [
  { file: 'dashboard-command-center.webp', build: svgDashboardCommandCenter },
  { file: 'dashboard-launchpad-budget.webp', build: svgDashboardLaunchpadBudget },
  { file: 'dashboard-settings-byok.webp', build: svgDashboardSettingsByok },
  { file: 'projects-library-filters.webp', build: svgProjectsLibraryFilters },
  { file: 'projects-card-budget.webp', build: svgProjectsCardBudget },
  { file: 'projects-agency-kanban.webp', build: svgProjectsKanban },
  { file: 'series-reference-library.webp', build: svgSeriesReferenceLibrary },
  { file: 'series-publish-distribute.webp', build: svgSeriesPublishDistribute },
  { file: 'producer-team-routing.webp', build: svgProducerTeamRouting },
  { file: 'producer-continuity-quarantine.webp', build: svgProducerQuarantine },
  { file: 'producer-brand-legal.webp', build: svgProducerBrandLegal },
  { file: 'producer-clients-ops.webp', build: svgProducerClientsOps },
  { file: 'producer-property-tours.webp', build: svgProducerPropertyTours },
  { file: 'screening-analytics-hub.webp', build: svgScreeningAnalyticsHub },
]

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  for (const target of TARGETS) {
    const rawSvg = target.build()
    const svg = rawSvg.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/g, '&amp;')
    const outPath = join(OUT_DIR, target.file)
    await sharp(Buffer.from(svg), { density: 144 })
      .resize(W, H)
      .webp({ quality: 92, effort: 5 })
      .toFile(outPath)
    const sizeKb = Math.round(statSync(outPath).size / 1024)
    console.log(`✓ ${target.file} (${W}×${H}, ${sizeKb} KB)`)
  }
  console.log(`\nGenerated all ${TARGETS.length} Phase 2 walkthrough captures in ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

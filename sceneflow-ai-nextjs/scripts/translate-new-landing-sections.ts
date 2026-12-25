#!/usr/bin/env npx tsx
/**
 * Fast, glossary-protected Vertex AI batch translator for newly added landing
 * page namespaces and menu keys across all 13 non-English landing UI locales.
 *
 * Preserves all existing translations and `studioLanding` TypeScript parity.
 *
 * Usage: npx tsx scripts/translate-new-landing-sections.ts
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import { LANDING_TRANSLATE_LANGUAGES } from '../src/config/landingTranslateLanguages'
import {
  WORLD_CLASS_LANDING_COPY,
  WORLD_CLASS_LANDING_TRANSLATIONS,
} from '../src/config/landing/worldClassLandingCopy'
import {
  deepMerge,
  flattenMessages,
  shouldSkipTranslation,
  toGoogleTarget,
  translateFlatMessages,
  unflattenMessages,
} from './lib/landingMessageTranslate'
import { batchTranslateWithVertexAI } from '../src/lib/vertexai/translate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const MESSAGES_DIR = join(ROOT, 'messages')

config({ path: join(ROOT, '.env.vercel.local') })
config({ path: join(ROOT, '.env.local'), override: true })

const TARGET_NAMESPACES = [
  'metadata',
  'nav',
  'hero',
  'landingActs',
  'audienceSolutions',
  'solutionPages',
  'productionExamplesExtras',
  'blueprintSpotlight',
  'sceneProductionLine',
  'keyFeaturesExtras',
  'monetizeHub',
  'indieMonetization',
  'videoServicesExtras',
  'immersiveTour',
  'pricing',
  'pricingExtras',
  'trustExtras',
  'forFilmmakers',
  'founderSection',
] as const

function setAtPath(root: Record<string, unknown>, path: string, value: string) {
  const parts = path.split('.')
  let current: Record<string, unknown> | unknown[] = root
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]
    const next = parts[i + 1]
    const nextIsIndex = /^\d+$/.test(next)
    if (Array.isArray(current)) {
      const idx = Number(part)
      if (current[idx] == null) current[idx] = nextIsIndex ? [] : {}
      current = current[idx] as Record<string, unknown> | unknown[]
    } else {
      if (current[part] == null) current[part] = nextIsIndex ? [] : {}
      current = current[part] as Record<string, unknown> | unknown[]
    }
  }
  const last = parts[parts.length - 1]
  if (Array.isArray(current)) {
    current[Number(last)] = value
  } else {
    current[last] = value
  }
}

async function syncOneLocale(en: Record<string, unknown>, locale: string) {
  const localePath = join(MESSAGES_DIR, `${locale}.json`)
  const existing = existsSync(localePath)
    ? (JSON.parse(readFileSync(localePath, 'utf8')) as Record<string, unknown>)
    : {}

  const scopedEn: Record<string, unknown> = {}
  for (const ns of TARGET_NAMESPACES) {
    if (en[ns] != null) scopedEn[ns] = en[ns]
  }

  const enFlat = flattenMessages(scopedEn)
  const existingFlat = flattenMessages(existing)

  const missingFlat: Record<string, string> = {}
  const structuralFlat: Record<string, string> = {}

  const forceArg = process.argv.find((a) => a.startsWith('--force-keys='))
  const forcedKeys = new Set(
    forceArg ? forceArg.slice('--force-keys='.length).split(',').filter(Boolean) : []
  )
  const forcePrefixArg = process.argv.find((a) => a.startsWith('--force-prefixes='))
  const forcedPrefixes = forcePrefixArg
    ? forcePrefixArg.slice('--force-prefixes='.length).split(',').filter(Boolean)
    : []

  for (const [path, enVal] of Object.entries(enFlat)) {
    if (shouldSkipTranslation(path, enVal) || !enVal.trim()) {
      if (existingFlat[path] !== enVal) structuralFlat[path] = enVal
      continue
    }
    const cur = existingFlat[path]
    const isForced =
      forcedKeys.has(path) || forcedPrefixes.some((prefix) => path.startsWith(prefix))
    if (cur === undefined || isForced) {
      missingFlat[path] = enVal
    }
  }

  const mirrorOnly = process.argv.includes('--mirror-studio-only')
  const count = mirrorOnly ? 0 : Object.keys(missingFlat).length
  const tsStudio =
    WORLD_CLASS_LANDING_TRANSLATIONS[locale as keyof typeof WORLD_CLASS_LANDING_TRANSLATIONS]

  if (mirrorOnly) {
    if (!tsStudio) return
    const merged = { ...existing, studioLanding: tsStudio }
    writeFileSync(localePath, `${JSON.stringify(merged, null, 2)}\n`)
    console.log(`[${locale}] ✓ Mirrored studioLanding into ${localePath}`)
    return
  }

  if (count === 0 && Object.keys(structuralFlat).length === 0) {
    console.log(`[${locale}] Already up to date (0 missing keys).`)
    return
  }

  console.log(`[${locale}] Translating ${count} missing landing strings directly via Vertex AI…`)
  const paths = Object.keys(missingFlat)
  const out = structuredClone(existing)
  for (const [p, v] of Object.entries(structuralFlat)) {
    setAtPath(out, p, v)
  }

  const chunkSize = 24
  for (let i = 0; i < paths.length; i += chunkSize) {
    const slice = paths.slice(i, i + chunkSize)
    const texts = slice.map((p) => missingFlat[p])
    const results = await batchTranslateWithVertexAI(texts, toGoogleTarget(locale), 'en')
    slice.forEach((p, idx) => {
      setAtPath(out, p, results[idx]?.translatedText || texts[idx])
    })
  }

  if (tsStudio) {
    out.studioLanding = tsStudio
  }
  writeFileSync(localePath, `${JSON.stringify(out, null, 2)}\n`)
  console.log(`[${locale}] ✓ Updated ${localePath} (${count} missing keys filled)`)
}

const LOCALE_TS_FILE_MAP: Record<string, string> = {
  es: 'es.ts',
  pt: 'pt.ts',
  hi: 'hi.ts',
  'zh-CN': 'zhCN.ts',
  ar: 'ar.ts',
  th: 'th.ts',
  ja: 'ja.ts',
  ko: 'ko.ts',
  de: 'de.ts',
  fr: 'fr.ts',
  it: 'it.ts',
  nl: 'nl.ts',
  ru: 'ru.ts',
}

async function syncProducerTrackAcrossLocales() {
  const producerTrack = WORLD_CLASS_LANDING_COPY.useCaseDirectory.tracks[2]
  const commercialIcons = WORLD_CLASS_LANDING_COPY.useCaseDirectory.tracks[1].featureIcons
  const sourceFlat = {
    tabLabel: producerTrack.tabLabel,
    badge: producerTrack.badge,
    headline: producerTrack.headline,
    description: producerTrack.description,
  }
  const targets = LANDING_TRANSLATE_LANGUAGES.map((l) => l.code).filter((c) => c !== 'en')
  for (const locale of targets) {
    const file = join(ROOT, 'src/config/landing/locales', LOCALE_TS_FILE_MAP[locale])
    let src = readFileSync(file, 'utf8')
    if (src.includes("id: 'producer-ops-academy'")) {
      console.log(`[${locale}] already has producer-ops-academy`)
      continue
    }
    const translated = await translateFlatMessages(sourceFlat, locale, 'vertex', 8)
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const newTrackBlock = `      {
        id: 'producer-ops-academy',
        tabLabel: '${esc(translated.tabLabel)}',
        badge: '${esc(translated.badge)}',
        headline: '${esc(translated.headline)}',
        description:
          '${esc(translated.description)}',
        featureIcons: [
          ${producerTrack.featureIcons.map((i) => `'${i}'`).join(',\n          ')},
        ],
      },
      {
        id: 'series-animation',`
    if (!src.includes("      {\n        id: 'series-animation',")) {
      throw new Error(`Could not find series-animation anchor in ${file}`)
    }
    src = src.replace("      {\n        id: 'series-animation',", newTrackBlock)
    const commercialIdx = src.indexOf("id: 'commercial-training'")
    const nextTrackIdx = src.indexOf("id: 'producer-ops-academy'")
    if (commercialIdx > -1 && nextTrackIdx > commercialIdx) {
      const segment = src.slice(commercialIdx, nextTrackIdx)
      const replacedSegment = segment.replace(
        /featureIcons:\s*\[[\s\S]*?\],/,
        `featureIcons: [\n          ${commercialIcons.map((i) => `'${i}'`).join(',\n          ')},\n        ],`
      )
      src = src.slice(0, commercialIdx) + replacedSegment + src.slice(nextTrackIdx)
    }
    writeFileSync(file, src)
    console.log(`[${locale}] ✓ Updated ${LOCALE_TS_FILE_MAP[locale]}`)
  }
}

const SFAI_LEAK_RE =
  /sfa[ia][a-z0-9_]|sfa[a-z_]*term|\bSFAI\b|एसएफएआई|مصطلح غرفة الفحص|ข้อกำหนดห้องพัก/i

async function repairSfaiLeaksAcrossLocales(en: Record<string, unknown>) {
  const enFlat = flattenMessages(en)
  const targets = LANDING_TRANSLATE_LANGUAGES.map((l) => l.code).filter((c) => c !== 'en')
  for (const locale of targets) {
    const localePath = join(MESSAGES_DIR, `${locale}.json`)
    const existing = JSON.parse(readFileSync(localePath, 'utf8')) as Record<string, unknown>
    const locFlat = flattenMessages(existing)

    const leakedPaths = Object.entries(locFlat)
      .filter(([, val]) => SFAI_LEAK_RE.test(val))
      .map(([path]) => path)

    if (leakedPaths.length === 0) {
      console.log(`[${locale}] 0 SFAI leaks`)
      continue
    }

    const sourceTexts = leakedPaths.map((p) => enFlat[p] ?? locFlat[p])
    console.log(`[${locale}] Repairing ${leakedPaths.length} SFAI glossary leak(s) directly via Vertex AI…`)
    const results = await batchTranslateWithVertexAI(sourceTexts, toGoogleTarget(locale), 'en')

    const out = structuredClone(existing)
    leakedPaths.forEach((p, idx) => {
      setAtPath(out, p, results[idx]?.translatedText || sourceTexts[idx])
    })

    writeFileSync(localePath, `${JSON.stringify(out, null, 2)}\n`)
    console.log(`[${locale}] ✓ Repaired ${leakedPaths.length} key(s)`)
  }
}

async function main() {
  if (process.argv.includes('--sync-producer-track')) {
    await syncProducerTrackAcrossLocales()
    return
  }
  const en = JSON.parse(readFileSync(join(MESSAGES_DIR, 'en.json'), 'utf8')) as Record<
    string,
    unknown
  >
  if (process.argv.includes('--repair-sfai-leaks')) {
    await repairSfaiLeaksAcrossLocales(en)
    return
  }
  const targets = LANDING_TRANSLATE_LANGUAGES.map((l) => l.code).filter((c) => c !== 'en')

  let cursor = 0
  const concurrency = 3
  const failed: string[] = []

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < targets.length) {
        const locale = targets[cursor++]
        try {
          await syncOneLocale(en, locale)
        } catch (err) {
          console.error(`[${locale}] FAILED:`, (err as Error).message)
          failed.push(locale)
        }
      }
    })
  )

  if (failed.length > 0) {
    console.error(`Failed locales: ${failed.join(', ')}`)
    process.exit(1)
  }
  console.log(`\n✓ Translated all ${targets.length} non-English landing UI locales cleanly.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

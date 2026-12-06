import { readFileSync, readdirSync, statSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  GEMINI_PRODUCT_MODELS,
  GEMINI_TEXT_MODEL_CANDIDATES,
  GEMINI_TEXT_MODELS,
  buildThinkingConfig,
  getAudienceResonanceModel,
  getAudienceResonanceSynthesisModel,
  getGeminiProductModel,
  getGeminiTextModel,
  getModelFamily,
  getScriptGenerationModel,
  isGemini4Model,
  isModernGeminiModel,
  normalizeGeminiTextModel,
} from '@/lib/config/modelConfig'
import { GEMINI_QUOTA_FALLBACK_CHAIN } from '@/lib/vertexai/geminiTextFallback'
import { resolveGemini3ThinkingLevel } from '@/lib/vertexai/gemini'

const fixturePath = path.join(
  process.cwd(),
  'src/lib/config/__fixtures__/aiGatewayGeminiModelIds.json'
)

function gatewayIds(): Set<string> {
  return new Set(JSON.parse(readFileSync(fixturePath, 'utf8')) as string[])
}

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) {
      if (name === 'node_modules' || name === '__tests__' || name === '.next') continue
      walkTsFiles(full, out)
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.backup')) {
      out.push(full)
    }
  }
  return out
}

describe('normalizeGeminiTextModel', () => {
  it('remaps the invalid gemini-3.0-flash id to the GA workhorse', () => {
    expect(normalizeGeminiTextModel('gemini-3.0-flash')).toBe(GEMINI_PRODUCT_MODELS.workhorse)
    expect(normalizeGeminiTextModel('gemini-3.0-flash')).toBe(getGeminiTextModel('flash'))
  })

  it('remaps stale lite-preview to the Gateway lite id', () => {
    expect(normalizeGeminiTextModel('gemini-3.1-flash-lite-preview')).toBe(
      GEMINI_PRODUCT_MODELS.lite
    )
  })

  it('leaves verified ids unchanged', () => {
    expect(normalizeGeminiTextModel('gemini-3.5-flash')).toBe('gemini-3.5-flash')
    expect(normalizeGeminiTextModel('gemini-3.6-flash')).toBe('gemini-3.6-flash')
    expect(normalizeGeminiTextModel('gemini-2.5-flash')).toBe('gemini-2.5-flash')
  })
})

describe('Gateway-verified Gemini text defaults', () => {
  it('uses Gemini 4 Neon/Hydrogen on critical surfaces and gemini-3.8-flash as general workhorse', () => {
    expect(GEMINI_PRODUCT_MODELS.flagship).toBe('gemini-4-neon')
    expect(GEMINI_PRODUCT_MODELS.gen4Fast).toBe('gemini-4-hydrogen')
    expect(GEMINI_PRODUCT_MODELS.workhorse).toBe('gemini-3.8-flash')
    expect(GEMINI_PRODUCT_MODELS.prior).toBe('gemini-3.6-flash')
    expect(getGeminiProductModel('series')).toBe('gemini-3.8-flash')
    expect(getGeminiProductModel('blueprint')).toBe('gemini-3.8-flash')
    expect(getGeminiTextModel('flash')).toBe('gemini-3.8-flash')
    expect(GEMINI_TEXT_MODELS['3-flash']).toBe('gemini-3.8-flash')
    expect(GEMINI_TEXT_MODELS['3-flash-lite']).toBe('gemini-3.5-flash-lite')
    expect(getGeminiTextModel('pro')).toBe('gemini-4-neon')
    expect(getAudienceResonanceModel()).toBe('gemini-4-hydrogen')
    expect(getAudienceResonanceSynthesisModel()).toBe('gemini-4-neon')
    expect(getScriptGenerationModel()).toBe('gemini-4-neon')
  })

  it('keeps defaults and candidates inside the Gateway snapshot', () => {
    const ids = gatewayIds()
    expect(ids.has('gemini-3.0-flash')).toBe(false)
    expect(ids.has(GEMINI_PRODUCT_MODELS.flagship)).toBe(true)
    expect(ids.has(GEMINI_PRODUCT_MODELS.gen4Fast)).toBe(true)
    expect(ids.has(GEMINI_PRODUCT_MODELS.workhorse)).toBe(true)
    expect(ids.has(getGeminiTextModel('flash'))).toBe(true)
    expect(ids.has(getGeminiTextModel('pro'))).toBe(true)
    expect(ids.has(GEMINI_TEXT_MODELS['3-flash-lite'])).toBe(true)
    for (const candidate of GEMINI_TEXT_MODEL_CANDIDATES) {
      expect(ids.has(candidate), `${candidate} missing from Gateway fixture`).toBe(true)
    }
  })

  it('ranks candidates newest-first without invented ids', () => {
    expect(GEMINI_TEXT_MODEL_CANDIDATES[0]).toBe(GEMINI_PRODUCT_MODELS.flagship)
    expect(GEMINI_TEXT_MODEL_CANDIDATES[1]).toBe(GEMINI_PRODUCT_MODELS.gen4Fast)
    expect(GEMINI_TEXT_MODEL_CANDIDATES[2]).toBe(GEMINI_PRODUCT_MODELS.workhorse)
    expect(GEMINI_TEXT_MODEL_CANDIDATES).toContain('gemini-3.7-flash')
    expect(GEMINI_TEXT_MODEL_CANDIDATES).toContain('gemini-3.6-flash')
    expect(GEMINI_TEXT_MODEL_CANDIDATES).toContain('gemini-3.5-flash')
    expect(GEMINI_TEXT_MODEL_CANDIDATES).not.toContain('gemini-3.0-flash')
    expect(GEMINI_TEXT_MODEL_CANDIDATES).not.toContain('gemini-3.1-flash-lite-preview')
  })

  it('chains gemini-4-neon → gemini-4-hydrogen → workhorse → prior → 3.5-flash → lite → 2.5-flash', () => {
    expect([...GEMINI_QUOTA_FALLBACK_CHAIN]).toEqual([
      'gemini-4-neon',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-2.5-flash',
    ])
  })

  it('recognizes Gemini 4 family, global routing, and safe thinking levels', () => {
    expect(isGemini4Model('gemini-4-neon')).toBe(true)
    expect(isGemini4Model('gemini-4-hydrogen')).toBe(true)
    expect(isGemini4Model('gemini-3.8-flash')).toBe(false)
    expect(isModernGeminiModel('gemini-4-neon')).toBe(true)
    expect(isModernGeminiModel('gemini-3.8-flash')).toBe(true)
    expect(isModernGeminiModel('gemini-2.5-flash')).toBe(false)
    expect(getModelFamily('gemini-4-neon')).toBe('4.0')
    expect(getModelFamily('gemini-3.8-flash')).toBe('3.0')
    expect(getModelFamily('gemini-2.5-flash')).toBe('2.5')

    // Never pass 'minimal' to Gemini 4 (causes HTTP 400); map cleanly to LOW
    expect(resolveGemini3ThinkingLevel('minimal', undefined, 'gemini-4-hydrogen')).toBe('LOW')
    expect(resolveGemini3ThinkingLevel('xhigh', undefined, 'gemini-4-neon')).toBe('XHIGH')
    expect(resolveGemini3ThinkingLevel('xhigh', undefined, 'gemini-3.8-flash')).toBe('HIGH')
    expect(buildThinkingConfig('gemini-4-neon', { thinkingLevel: 'minimal' })).toEqual({
      thinkingLevel: 'LOW',
    })
  })
})

describe('product surface model source guard', () => {
  /** Product-surface files that must resolve models via helpers — no `model: 'gemini-…'` literals. */
  const productSurfaceFiles = [
    // series
    'src/app/api/series/[seriesId]/generate/route.ts',
    'src/app/api/series/[seriesId]/apply-fix/route.ts',
    'src/app/api/series/[seriesId]/episodes/add/route.ts',
    'src/app/api/series/[seriesId]/edit-storyline/route.ts',
    'src/app/api/series/[seriesId]/analyze-resonance/route.ts',
    'src/app/api/series/[seriesId]/generate-titles/route.ts',
    // blueprint
    'src/app/api/ideation/film-treatment/route.ts',
    'src/app/api/blueprint/refine-concept/route.ts',
    'src/app/api/blueprint/import-treatment/route.ts',
    'src/app/api/ideation/generate-sequential/route.ts',
    // script
    'src/app/api/vision/generate-script/route.ts',
    'src/app/api/vision/generate-script-v2/route.ts',
    'src/app/api/script/complete-gaps/route.ts',
    // audience_resonance
    'src/app/api/treatment/audience-resonance/route.ts',
    'src/lib/script/audienceResonance/scenePass.ts',
    'src/lib/script/audienceResonance/synthesisPass.ts',
    // dialog / refine
    'src/app/api/treatment/refine/route.ts',
    'src/app/api/ideation/refine-treatment/route.ts',
  ]

  it('forbids hardcoded model: gemini-* literals on product surfaces', () => {
    const offenders: string[] = []
    for (const relative of productSurfaceFiles) {
      const file = path.join(process.cwd(), relative)
      const source = readFileSync(file, 'utf8')
      const hardcoded = source.match(/model:\s*['"]gemini-[^'"]+['"]/g) || []
      if (hardcoded.length > 0) {
        offenders.push(`${relative}: ${hardcoded.join(', ')}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps the workhorse pin inside the Gateway fixture', () => {
    expect(gatewayIds().has(GEMINI_PRODUCT_MODELS.workhorse)).toBe(true)
  })

  it('resolves all four product surfaces through their Gateway-verified pins', () => {
    expect(getGeminiProductModel('series')).toBe(GEMINI_PRODUCT_MODELS.workhorse)
    expect(getGeminiProductModel('blueprint')).toBe(GEMINI_PRODUCT_MODELS.workhorse)
    expect(getGeminiProductModel('script')).toBe(GEMINI_PRODUCT_MODELS.flagship)
    expect(getGeminiProductModel('audience_resonance')).toBe(GEMINI_PRODUCT_MODELS.gen4Fast)
  })

  it('honors GEMINI_SCRIPT_MODEL unless GEMINI_MODEL rollback is set', () => {
    const prevScript = process.env.GEMINI_SCRIPT_MODEL
    const prevGlobal = process.env.GEMINI_MODEL
    try {
      delete process.env.GEMINI_MODEL
      process.env.GEMINI_SCRIPT_MODEL = 'gemini-3.1-pro-preview'
      expect(getScriptGenerationModel()).toBe('gemini-3.1-pro-preview')
      process.env.GEMINI_MODEL = 'gemini-3.5-flash'
      expect(getScriptGenerationModel()).toBe('gemini-3.5-flash')
    } finally {
      if (prevScript === undefined) delete process.env.GEMINI_SCRIPT_MODEL
      else process.env.GEMINI_SCRIPT_MODEL = prevScript
      if (prevGlobal === undefined) delete process.env.GEMINI_MODEL
      else process.env.GEMINI_MODEL = prevGlobal
    }
  })

  it('uses high thinking on live script authorship and medium on the legacy 60s path', () => {
    const v2 = readFileSync(
      path.join(process.cwd(), 'src/app/api/vision/generate-script-v2/route.ts'),
      'utf8'
    )
    const gaps = readFileSync(
      path.join(process.cwd(), 'src/app/api/script/complete-gaps/route.ts'),
      'utf8'
    )
    const v1 = readFileSync(
      path.join(process.cwd(), 'src/app/api/vision/generate-script/route.ts'),
      'utf8'
    )
    expect(v2).toContain("thinkingLevel: 'high'")
    expect(gaps).toContain("thinkingLevel: 'high'")
    expect(v1).toContain("thinkingLevel: 'medium'")
  })

  it('raises dialog-edit thinking without moving Series/Blueprint refine onto Pro', () => {
    const applyFix = readFileSync(
      path.join(process.cwd(), 'src/app/api/series/[seriesId]/apply-fix/route.ts'),
      'utf8'
    )
    const storyline = readFileSync(
      path.join(process.cwd(), 'src/app/api/series/[seriesId]/edit-storyline/route.ts'),
      'utf8'
    )
    const refine = readFileSync(
      path.join(process.cwd(), 'src/app/api/treatment/refine/route.ts'),
      'utf8'
    )
    const expertRefine = readFileSync(
      path.join(process.cwd(), 'src/app/api/ideation/refine-treatment/route.ts'),
      'utf8'
    )
    expect(applyFix).toContain("thinkingLevel: 'medium'")
    expect(storyline).toContain("thinkingLevel: 'medium'")
    // Blueprint refine reasons at medium on the Flash workhorse. Quality comes
    // from the thinking level, not from the older `pro` preview tier.
    expect(refine).toContain("getGeminiTextModel('flash')")
    expect(refine).toContain("thinkingLevel: 'medium'")
    expect(refine).not.toContain("getGeminiTextModel('pro')")
    expect(expertRefine).toContain("getGeminiTextModel('flash')")
    expect(expertRefine).toContain("thinkingLevel: 'low'")
    expect(expertRefine).not.toContain('generateText(prompt, { })')
  })

  it('keeps the guided-revise rewrite on the Flash workhorse at high thinking', () => {
    const guidedRevise = readFileSync(
      path.join(process.cwd(), 'src/lib/treatment/runGuidedRevise.ts'),
      'utf8'
    )
    // The rewrite step used to select `pro` (gemini-3.1-pro-preview, seven
    // minor versions behind Flash) and then run it at minimal thinking.
    expect(guidedRevise).not.toContain("getGeminiTextModel('pro')")
    expect(guidedRevise).not.toContain("thinkingLevel: 'minimal' as const")
    expect(guidedRevise).toContain("'high'")
  })
})

describe('runtime sources do not hardcode gemini-3.0-flash', () => {
  it('has no request-path literals outside the alias map', () => {
    const roots = [
      path.join(process.cwd(), 'src/app'),
      path.join(process.cwd(), 'src/lib'),
      path.join(process.cwd(), 'src/services'),
    ]
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of walkTsFiles(root)) {
        if (file.endsWith('modelConfig.ts')) continue
        const source = readFileSync(file, 'utf8')
        if (source.includes("'gemini-3.0-flash'") || source.includes('"gemini-3.0-flash"')) {
          offenders.push(path.relative(process.cwd(), file))
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('has no hardcoded gemini-3.1-pro-preview literals outside modelConfig and defaults gemini.ts to Flash', () => {
    const roots = [
      path.join(process.cwd(), 'src/app'),
      path.join(process.cwd(), 'src/lib'),
      path.join(process.cwd(), 'src/services'),
    ]
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of walkTsFiles(root)) {
        if (file.endsWith('modelConfig.ts')) continue
        const source = readFileSync(file, 'utf8')
        if (
          source.includes("'gemini-3.1-pro-preview'") ||
          source.includes('"gemini-3.1-pro-preview"')
        ) {
          offenders.push(path.relative(process.cwd(), file))
        }
      }
    }
    expect(offenders).toEqual([])

    const geminiClient = readFileSync(
      path.join(process.cwd(), 'src/lib/vertexai/gemini.ts'),
      'utf8'
    )
    expect(geminiClient).not.toContain("getGeminiTextModel('pro')")
    expect(geminiClient).toContain("getGeminiTextModel('flash')")
    expect(geminiClient).toContain('include_thoughts: false')
  })
})

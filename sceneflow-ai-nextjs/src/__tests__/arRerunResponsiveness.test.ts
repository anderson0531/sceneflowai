import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const modalSource = fs.readFileSync(
  path.resolve(__dirname, '../components/vision/ScriptReviewModal.tsx'),
  'utf8'
)

const visionPageSource = fs.readFileSync(
  path.resolve(__dirname, '../app/dashboard/workflow/vision/[projectId]/page.tsx'),
  'utf8'
)

describe('AR Analysis Re-run button responsiveness & feedback', () => {
  it('never blocks handleRegenerate on await onSaveFilmingStyle before starting analysis', () => {
    const fnMatch = modalSource.match(
      /const handleRegenerate = async \(\) => \{[\s\S]*?\n  \}/
    )
    expect(fnMatch).not.toBeNull()
    const body = fnMatch![0]

    expect(body).not.toContain('await onSaveFilmingStyle')
    expect(body).toContain('regeneratingRef.current')
    expect(body).toContain('setIsStartingAnalysis(true)')
    expect(body).toContain('await onRegenerate(')
    expect(body).toContain('setIsStartingAnalysis(false)')
  })

  it('renders an in-modal active status banner and binds all Re-run/Analyze buttons to isAnalysisActive', () => {
    expect(modalSource).toContain('const isAnalysisActive = isGenerating || isStartingAnalysis')
    expect(modalSource).toContain('Starting Audience Resonance analysis…')
    expect(modalSource).toContain('role="status"')

    // No Re-run / Analyze button should rely solely on the lagging parent `isGenerating` prop
    const regenerateButtons = modalSource.match(
      /<Button[\s\S]*?onClick=\{\(\) => void handleRegenerate\(\)\}[\s\S]*?<\/Button>/g
    )
    expect(regenerateButtons && regenerateButtons.length).toBeGreaterThanOrEqual(5)
    for (const btn of regenerateButtons || []) {
      expect(btn).toContain('disabled={isAnalysisActive}')
      expect(btn).toMatch(/Starting/)
      expect(btn).toMatch(/Analyzing/)
    }
  })

  it('skips redundant saveFilmingStyle PUTs when filmingStyle is unchanged', () => {
    const fnMatch = visionPageSource.match(
      /const handleSaveFilmingStyle = useCallback\([\s\S]*?\n  \)/
    )
    expect(fnMatch).not.toBeNull()
    const body = fnMatch![0]
    expect(body).toContain('readFilmingStyleFromMetadata(currentMeta)')
    expect(body).toContain('JSON.stringify(existingStyle) === JSON.stringify(nextStyle)')
  })

  it('guards handleGenerateReviews against re-entry and gives analysisStarting dock priority', () => {
    expect(visionPageSource).toContain(
      'if (!currentScript || !projectId || analysisStartingRef.current) return'
    )
    expect(visionPageSource).toContain('analysisProgress={')
    expect(visionPageSource).toContain('analysisStatusLabel={')
    expect(visionPageSource).toContain('onCancelAnalysis={')
    expect(visionPageSource).toMatch(
      /<BackgroundJobDock[\s\S]*?job=\{\s*analysisStarting\s*\?\s*\{\s*id:\s*'starting-script-analysis'/
    )
  })
})

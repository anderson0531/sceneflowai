import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  runProductionAgent,
  type ProductionAgentDeps,
  type ProductionBuilderOptions,
} from '@/lib/production/runProductionAgent'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('Production Director optimization & per-scene agent restoration', () => {
  it('restores dedicated single-scene Stills, Clips, Audio, and Scene agent dialogs', () => {
    const stillsViewer = readSource('src/components/vision/SceneStoryboardFrameViewer.tsx')
    const directorConsole = readSource('src/components/vision/scene-production/DirectorConsoleImpl.tsx')
    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')

    // Stills Agent opens ExpressSceneConfirmDialog directly
    expect(stillsViewer).toContain('setExpressSceneDialogOpen(true)')
    expect(stillsViewer).not.toContain('openProductionBuilder(')
    // Individual shot Generate Still does not hijack into batch dialog
    expect(stillsViewer).not.toContain('routeGenerateToExpress:')

    // Clips Agent opens VideoAgentConfirmDialog directly
    expect(directorConsole).toContain('setVideoAgentDialogOpen(true)')
    expect(directorConsole).not.toContain('openProductionBuilder(')

    // Audio Agent and Scene Agent open their focused single-scene dialogs directly
    expect(scriptPanel).toContain('onOpenAudioAgent={() => setExpressAudioDialogOpen(true)}')
    expect(scriptPanel).toContain('if (canOpen) setExpressGenerateAllDialogOpen(true)')
    expect(scriptPanel).not.toContain('openProductionBuilder(')
  })

  it('adds consistent Generate Still, Shot Director, and Upload controls to Stills matching Clips', () => {
    const stillsViewer = readSource('src/components/vision/SceneStoryboardFrameViewer.tsx')
    const imageFrame = readSource('src/components/vision/SceneImageFrame.tsx')
    const clipsGallery = readSource('src/components/vision/scene-production/BeatVideoGallery.tsx')

    // Stills always-visible shot bar below preview
    expect(stillsViewer).toContain("'Generate Still'")
    expect(stillsViewer).toContain("'Regenerate Still'")
    expect(stillsViewer).toContain('Shot Director')
    expect(stillsViewer).toContain('title="Upload still image"')
    expect(stillsViewer).toContain('accept="image/*"')

    // Stills empty state exposes Generate Still, Shot Director (always when onDirector is passed), and Upload
    expect(imageFrame).toContain("generateLabel ?? (imageError ? 'Rerun' : 'Generate Still')")
    expect(imageFrame).toContain('{onDirector && (')
    expect(imageFrame).not.toContain('{policyError && onDirector && (')

    // Clips bottom bar exposes symmetrical Generate clip, Shot Director, and Upload
    expect(clipsGallery).toContain('Generate clip')
    expect(clipsGallery).toContain('Shot Director')
    expect(clipsGallery).toContain('title="Upload clip video"')
  })

  it('does not force end-frame generation during Pre-Vis Stills-only Production Director runs', async () => {
    const runSceneStills = vi.fn(async () => ({ count: 3, rateLimitedItems: [], failedItems: [] }))
    const deps: ProductionAgentDeps = {
      projectId: 'proj-stills-only',
      projectTitle: 'Single Scene Test',
      ensureSceneDirection: vi.fn(async () => {}),
      ensureSceneReferences: vi.fn(async () => {}),
      runSceneAudio: vi.fn(async () => 0),
      runSceneStills,
      ensureSceneSegments: vi.fn(async () => []),
      optimizeShotDirection: vi.fn(async () => {}),
      generateSegmentClip: vi.fn(async () => {}),
      renderSceneMp4: vi.fn(async () => undefined),
      assembleMasterStream: vi.fn(async () => undefined),
      mintScreeningLink: vi.fn(async () => undefined),
      runPromoStage: vi.fn(async () => undefined),
      onNotify: vi.fn(async () => {}),
      onProgress: vi.fn(),
    }

    const options: ProductionBuilderOptions = {
      scopeMode: 'custom',
      selectedSceneIndices: [0],
      stages: ['previs'],
      previsIncludeAudio: false,
      previsIncludeStills: true,
      quality: 'draft',
      language: 'en',
      missingOnly: true,
      optimizeShotDirection: true,
      autoRerunFailedShots: true,
      creativeClipPolicyFallback: true,
      checkpointMode: 'autonomous',
      notificationFrequency: 'completion_only',
      mintScreeningLink: false,
    }

    await runProductionAgent(options, deps)

    expect(runSceneStills).toHaveBeenCalledTimes(1)
    expect(runSceneStills).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        includeEndFrames: false,
        missingOnly: true,
      })
    )
    expect(deps.runSceneAudio).not.toHaveBeenCalled()
  })

  it('fixes ProductionBuilderDialog scene-scope race, adds Stills Only preset, and reports true stills failure counts', () => {
    const dialog = readSource('src/components/vision/ProductionBuilderDialog.tsx')
    const page = readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')

    // Stills Only preset + atomic scope handling (no reactive scopeMode overwrite effect)
    expect(dialog).toContain("applyPreset('stills_only')")
    expect(dialog).toContain('Stills Only')
    expect(dialog).toContain('handleScopeModeChange')
    expect(dialog).toContain('{includesClips && (')
    expect(dialog).toContain('showAutonomyOptions')

    // Never fabricate beats.length stills on undefined expressOutcome
    expect(page).not.toContain(
      'count: expressOutcome?.count ?? (rateLimitedItems.length === 0 ? Math.max(1, beats.length) : 0)'
    )
  })

  it('exposes a Concurrent Runs selector defaulting to 1 on both Stills Agent and Clips Agent', () => {
    const stillsDialog = readSource('src/components/vision/ExpressSceneConfirmDialog.tsx')
    const clipsDialog = readSource('src/components/vision/VideoAgentConfirmDialog.tsx')
    const directorConsole = readSource('src/components/vision/scene-production/DirectorConsoleImpl.tsx')
    const page = readSource('src/app/dashboard/workflow/vision/[projectId]/page.tsx')

    // Stills Agent concurrent runs setting (default 1, selectable up to 6)
    expect(stillsDialog).toContain('DEFAULT_STILLS_AGENT_CONCURRENCY = 1')
    expect(stillsDialog).toContain('Concurrent Runs')
    expect(stillsDialog).toContain('1 (Safest)')
    expect(stillsDialog).toContain('concurrencyOverride: concurrency')

    // Clips Agent concurrent runs setting (default 1, selectable up to 4)
    expect(clipsDialog).toContain('DEFAULT_CLIPS_AGENT_CONCURRENCY = 1')
    expect(clipsDialog).toContain('Concurrent Runs')
    expect(clipsDialog).toContain('1 (Safest)')
    expect(clipsDialog).toContain('concurrency,')

    // Clips Agent honors selected concurrency in processQueue instead of hardcoding max
    expect(directorConsole).toContain('options.concurrency')
    expect(directorConsole).toContain('concurrency: requestedConcurrency')

    // Failed still retries run sequentially (concurrencyOverride: 1)
    expect(page).toContain('concurrencyOverride: 1')
  })
})

import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import {
  buildConsolidatedTakeConfig,
  buildDraftVideoGenerationConfig,
} from '@/lib/vision/segmentConfigBuilder'
import type { SceneSegment } from '@/components/vision/scene-production/types'
import type { SceneBeat } from '@/lib/script/segmentTypes'

const ROOT = path.resolve(__dirname, '../..')

function readSource(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), 'utf8')
}

describe('Shot Director — Session Stability, Explicit Clip Duration, and Unified UX', () => {
  it('honors explicit user clip durations on hero_action beats instead of snapping back to 6s', () => {
    const baseAction = {
      requestedSourceMethod: 'auto' as const,
      mode: 'standard' as const,
      quality: 'draft' as const,
      actionText:
        'Lunging across the concrete floor during the lake-effect storm, Nadia charges toward the reinforced brick pillar.',
      cameraMovement: 'Fast tracking shot',
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 2,
    }

    // Automatic default (no explicit user override) preserves Veo 3.1 6s I2V
    const autoDefault = resolveShotClipRoute(baseAction)
    expect(autoDefault.motionClass).toBe('hero_action')
    expect(autoDefault.preferOmni).toBe(false)
    expect(autoDefault.duration).toBe(6)

    // Explicit 15s -> honors 15s via Omni I2V (never snaps back to 6s)
    const user15 = resolveShotClipRoute({
      ...baseAction,
      requestedDuration: 15,
      userSelectedDuration: true,
    })
    expect(user15.preferOmni).toBe(true)
    expect(user15.method).toBe('I2V')
    expect(user15.duration).toBe(15)

    // Explicit 10s -> honors 10s via Omni I2V
    const user10 = resolveShotClipRoute({
      ...baseAction,
      requestedDuration: 10,
      userSelectedDuration: true,
    })
    expect(user10.preferOmni).toBe(true)
    expect(user10.method).toBe('I2V')
    expect(user10.duration).toBe(10)

    // Explicit 8s -> honors 8s on Veo 3.1 I2V (never clamped down to 6s)
    const user8 = resolveShotClipRoute({
      ...baseAction,
      requestedDuration: 8,
      userSelectedDuration: true,
    })
    expect(user8.preferOmni).toBe(false)
    expect(user8.method).toBe('I2V')
    expect(user8.duration).toBe(8)

    // Explicit 4s -> honors 4s on Veo 3.1 I2V
    const user4 = resolveShotClipRoute({
      ...baseAction,
      requestedDuration: 4,
      userSelectedDuration: true,
    })
    expect(user4.preferOmni).toBe(false)
    expect(user4.method).toBe('I2V')
    expect(user4.duration).toBe(4)

    // Hero action with Start+End bookends: ALWAYS preserves FTV on Omni 1.2 Flash (clamps 15s -> 10s max, never drops End Frame!)
    const bookend15 = resolveShotClipRoute({
      ...baseAction,
      hasEndFrame: true,
      requestedDuration: 15,
      userSelectedDuration: true,
    })
    expect(bookend15.preferOmni).toBe(true)
    expect(bookend15.method).toBe('FTV')
    expect(bookend15.duration).toBe(10)

    const bookend10 = resolveShotClipRoute({
      ...baseAction,
      hasEndFrame: true,
      requestedDuration: 10,
      userSelectedDuration: true,
    })
    expect(bookend10.preferOmni).toBe(true)
    expect(bookend10.method).toBe('FTV')
    expect(bookend10.duration).toBe(10)

    // Manual Frame (F2V) with Start+End bookends at 15s: preserves FTV (clamps to 10s on Omni 1.2 Flash)
    const manualBookend15 = resolveShotClipRoute({
      ...baseAction,
      requestedSourceMethod: 'frame',
      hasEndFrame: true,
      requestedDuration: 15,
      userSelectedDuration: true,
    })
    expect(manualBookend15.preferOmni).toBe(true)
    expect(manualBookend15.method).toBe('FTV')
    expect(manualBookend15.duration).toBe(10)

    // Hero action without Start Frame: explicit 15s honors 15s instead of 6s
    const noFrame15 = resolveShotClipRoute({
      ...baseAction,
      hasStartFrame: false,
      requestedDuration: 15,
      userSelectedDuration: true,
    })
    expect(noFrame15.preferOmni).toBe(true)
    expect(noFrame15.duration).toBe(15)

    // Manual Frame mode on hero_action: explicit 15s honors 15s instead of capping at 6s
    const manualFrame15 = resolveShotClipRoute({
      ...baseAction,
      requestedSourceMethod: 'frame',
      requestedDuration: 15,
      userSelectedDuration: true,
    })
    expect(manualFrame15.preferOmni).toBe(true)
    expect(manualFrame15.method).toBe('I2V')
    expect(manualFrame15.duration).toBe(15)
  })

  it('preserves userDurationSeconds across buildDraftVideoGenerationConfig and buildConsolidatedTakeConfig', () => {
    const segment: SceneSegment = {
      segmentId: 'seg-storm-1',
      sequenceIndex: 0,
      startTime: 0,
      endTime: 15,
      userDurationSeconds: 15,
      status: 'DRAFT',
      assetType: null,
      takes: [],
      segmentDirection: null,
      transitionType: 'CUT',
      beatId: 'bt-storm-1',
      startFrameUrl: 'https://example.com/start-storm.jpg',
      references: {
        startFrameUrl: 'https://example.com/start-storm.jpg',
        characterIds: ['c-nadia'],
        sceneRefIds: [],
        objectRefIds: [],
      },
    }
    const beat: SceneBeat = {
      beatId: 'bt-storm-1',
      sequenceIndex: 0,
      kind: 'action',
      actionDescription:
        'Lunging across the concrete floor during the storm, Nadia charges toward the intercom pillar.',
      storyboardStartImageUrl: 'https://example.com/start-storm.jpg',
      beatDirection: {
        shotType: 'Medium Tracking Shot',
        cameraMovement: 'Fast tracking shot',
        castInFrame: ['Nadia Koury'],
        physicalRealism: true,
      },
      referenceSelection: { characterIds: ['c-nadia'] },
    }
    const guideContext = {
      scene: { heading: 'INT. WHITE CITY SUBSTATION - NIGHT' } as never,
      sceneIndex: 0,
      projectCharacters: [
        { id: 'c-nadia', name: 'Nadia Koury', referenceImage: 'https://example.com/nadia.jpg' },
      ],
      locationReferences: [],
      objectReferences: [],
      fullScene: { heading: 'INT. WHITE CITY SUBSTATION - NIGHT', beats: [beat] },
    }

    const drafted = buildDraftVideoGenerationConfig(segment, undefined, [segment], guideContext)
    expect(drafted.config.duration).toBe(15)
    expect(drafted.config.userDurationOverride).toBe(true)

    const consolidated = buildConsolidatedTakeConfig({
      segment,
      allSegments: [segment],
      guideContext,
      savedConfig: drafted.config,
      quality: 'draft',
      generationMode: 'standard',
      sourceMethod: 'auto',
    })
    expect(consolidated.duration).toBe(15)
    expect(consolidated.userDurationOverride).toBe(true)
    expect(consolidated.preferOmni).toBe(true)
    expect(consolidated.prompt).toContain('Single continuous unbroken shot from 0s to 15s')
  })

  it('prevents parent re-renders from wiping Shot Director previews and stages duration cleanly', () => {
    const dialog = readSource('src/components/vision/BeatDirectorDialog.tsx')
    const editor = readSource('src/components/vision/BeatDirectionEditor.tsx')
    const consoleImpl = readSource(
      'src/components/vision/scene-production/DirectorConsoleImpl.tsx'
    )

    // Dialog initializes only on open transition or beat switch (never on defaultSelectedLocationIds reference churn)
    expect(dialog).toContain('initializedSessionBeatRef')
    expect(dialog).toContain('}, [open, beat.beatId])')
    expect(dialog).not.toMatch(/defaultSelectedLocationIds,\s*\n\s*defaultSelectedPropIds,\s*\n\s*referenceSelection\.objectRefIds/)

    // Editor memoizes defaultSelectedLocationIds instead of creating inline array literals on every render
    expect(editor).toContain('const defaultSelectedLocationIds = useMemo(')
    expect(editor).toContain('defaultSelectedLocationIds={defaultSelectedLocationIds}')

    // Shot Director stages clip duration locally and exposes unified sticky footer & References tab
    expect(dialog).toContain('draftClipDuration')
    expect(dialog).toContain('setDraftClipDuration(sec)')
    expect(dialog).toContain('Save changes')
    expect(dialog).toContain('Ready to save:')
    expect(dialog).toContain("modeTab === 'references'")
    expect(dialog).toContain('Clip action (${clipDurationSec}s)')
    expect(dialog).not.toContain("'Clip action (10s)'")

    // DirectorConsoleImpl records synchronous pending duration and durable segment.userDurationSeconds
    expect(consoleImpl).toContain('pendingUserDurationRef')
    expect(consoleImpl).toContain('userDurationSeconds: nextSeconds')
    expect(consoleImpl).toContain('userDurationOverride: true')
  })
})

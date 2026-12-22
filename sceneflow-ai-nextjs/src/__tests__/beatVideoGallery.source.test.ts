import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

function readSource(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8')
}

const GALLERY = 'src/components/vision/scene-production/BeatVideoGallery.tsx'
const FRAMES = 'src/components/vision/SceneStoryboardFrameViewer.tsx'
const CONSOLE = 'src/components/vision/scene-production/DirectorConsoleImpl.tsx'

function expectScrollableBeatPanel(source: string, label: string) {
  const stage = readSource('src/components/vision/scene-production/SceneBeatStage.tsx')
  expect(source).toContain('SceneBeatStage')
  expect(source).toContain(`railLabel="${label}"`)
  expect(stage).toContain('aria-label={railLabel}')
  expect(stage).toContain('max-h-[40vh]')
  expect(stage).toContain('lg:max-h-[min(72vh,40rem)]')
  expect(stage).toContain('overflow-y-auto')
  expect(stage).toContain('flex flex-col content-start')
  expect(stage).toContain('border-l-cyan-400')
  expect(stage).toContain('verticalListSortingStrategy')
  expect(stage).not.toContain('<img')
  expect(stage).not.toContain('grid grid-cols-2')
  expect(source).toContain('sticky top-2')
  expect(source).not.toContain('absolute left-0 top-0 bottom-0')
  expect(source).not.toContain('ml-[calc(30%+0.75rem)]')
}

describe('Video tab inline clip preview', () => {
  it('plays the selected complete clip in the preview pane instead of onPlay', () => {
    const gallery = readSource(GALLERY)
    expect(gallery).toContain('<video')
    expect(gallery).toContain('previewVideoUrl')
    expect(gallery).toContain('listPlayableTakes')
    expect(gallery).toContain('onRestoreTake')
    expect(gallery).toContain('Restore version')
    expect(gallery).toContain('togglePreviewPlayback')
    expect(gallery).toContain('Clip preview')
    expect(gallery).not.toContain('previewComplete &&')
    expect(gallery).toContain("aria-label={isPreviewPlaying ? 'Pause clip preview' : 'Play clip preview'}")
    expect(gallery).toContain('object-contain')
    expect(gallery).toContain("aria-label={isPreviewFullscreen ? 'Exit fullscreen' : 'View fullscreen'}")
    expect(gallery).not.toContain("from 'lucide-react''")
    expect(gallery).toContain("from 'lucide-react'")
  })

  it('scrolls beat cards in a panel beside a sticky preview', () => {
    expectScrollableBeatPanel(readSource(GALLERY), 'Shot clips')
    expectScrollableBeatPanel(readSource(FRAMES), 'Shot frames')
  })

  it('lists shots by number, type, and status without rail thumbnails', () => {
    const gallery = readSource(GALLERY)
    const frames = readSource(FRAMES)
    const direction = readSource('src/components/vision/scene-production/SceneDirectionWorkbench.tsx')
    const audio = readSource('src/components/vision/scene-production/SceneAudioWorkbench.tsx')
    const consoleSrc = readSource(CONSOLE)

    expect(gallery).toContain('shotKindMarker')
    expect(gallery).not.toContain('imageUrl: clip.thumbnailUrl')
    expect(gallery).not.toContain('TakeVersionThumb')
    expect(gallery).toContain('v{index + 1}')
    expect(gallery).toContain('Restore version')

    expect(frames).toContain('shotKindMarker')
    expect(frames).toContain("markers.push('Poster')")
    expect(frames).toContain("markers.push('End')")

    expect(direction).toContain('shotKindMarker(beat.kind)')
    expect(direction).not.toContain('imageUrl:')

    expect(audio).toContain("markers.push('SFX')")
    expect(audio).toContain("markers.push('Music')")
    expect(audio).toContain("markers.push('Excluded')")
    expect(audio).not.toContain('imageUrl: beat.storyboardImageUrl')

    expect(consoleSrc).toContain('kind: beat?.kind')
  })

  it('opens Screening Room Video for the scene instead of SceneVideoPlayer', () => {
    const consoleSrc = readSource(CONSOLE)
    const frames = readSource(FRAMES)
    expect(consoleSrc).toContain('Play Scene')
    expect(consoleSrc).toContain('onPlayScene')
    expect(consoleSrc).not.toContain('<SceneVideoPlayer')
    expect(consoleSrc).not.toContain('Play Beats')
    expect(frames).toContain('Play Pre-Vis')
    expect(frames).toContain('onPlayPreVis')
  })

  it('sizes both previews to the column and puts Direct Beat above the clip title', () => {
    const gallery = readSource(GALLERY)
    const frames = readSource(FRAMES)
    const stage = readSource('src/components/vision/scene-production/SceneBeatStage.tsx')
    expect(gallery).toContain('lg:min-w-[40rem]')
    expect(frames).toContain('lg:min-w-[40rem]')
    expect(stage).toContain('lg:min-w-[40rem]')
    expect(gallery).not.toContain('lg:w-auto')
    expect(frames).not.toContain('lg:w-auto')
    expect(gallery).toContain('w-[80%]')
    expect(gallery).not.toContain('max-w-md')
    expect(gallery).toContain('Shot Director')
    expect(gallery).toContain('onDirectBeat')
    expect(frames).toContain('Shot Director')
    expect(gallery).not.toContain('Frame-to-video')
    expect(gallery).not.toContain('Generate start and end frames')
    expect(gallery).not.toContain('Generate frame-to-video')
    expect(gallery).not.toContain('Use previous end frame')
    expect(gallery).toContain('use Shot Director to change this clip\'s video prompt')
    expect(gallery).toContain('Regenerate clip')
    expect(gallery).toContain('onChangeDuration')
    expect(gallery).not.toContain('Take (')
  })

  it('provides Copy prompt buttons for shot stills and shot clips across production views', () => {
    const gallery = readSource(GALLERY)
    const frames = readSource(FRAMES)
    const direction = readSource('src/components/vision/BeatDirectionEditor.tsx')
    const preVisDialog = readSource('src/components/vision/PreVisFramePromptDialog.tsx')
    const directorDialog = readSource('src/components/vision/scene-production/DirectorDialog.tsx')

    expect(frames).toContain('Copy still prompt for Google AI Studio')
    expect(frames).toContain('Still prompt copied')
    expect(gallery).toContain('Copy clip prompt for Google AI Studio')
    expect(gallery).toContain('Clip prompt copied')
    expect(direction).toContain('Copy still prompt')
    expect(direction).toContain('Copy clip prompt')
    expect(preVisDialog).toContain('Copy still prompt for Google AI Studio')
    expect(directorDialog).toContain('Copy clip prompt for Google AI Studio')
    expect(directorDialog).toContain('Copy assembled API prompt for Google AI Studio')
  })

  it('renders both the Version dropdown and selectable version buttons for master and language clips', () => {
    const gallery = readSource(GALLERY)
    const consoleSrc = readSource(CONSOLE)
    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    const mixer = readSource('src/components/vision/scene-production/SceneProductionMixer.tsx')

    expect(gallery).toContain('listClipVersionOptions')
    expect(gallery).toContain('clipVersionSelectionValue')
    expect(gallery).toContain("aria-label={languageStream ? 'Stream version' : 'Clip version'}")
    expect(gallery).toContain('showVersionDropdown')
    expect(gallery).toContain('version.id === activeVersionId')

    expect(consoleSrc).toContain('ct: s.currentTakeId')
    expect(consoleSrc).toContain('cts: s.currentTakeSelectedAt')
    expect(consoleSrc).toContain('lv: s.languageVersions')

    expect(scriptPanel).toContain('nextCurrentTakeId = seg.currentTakeId ?? srcSeg.currentTakeId')
    expect(scriptPanel).toContain('currentTakeSelectedAt: nextCurrentTakeSelectedAt')

    expect(mixer).toContain('chronologicalPlayableTakes(seg.takes, seg.activeAssetUrl)')
    expect(mixer).not.toContain('listPlayableTakes(seg)')
  })

  it('includes 15s in shot/beat clip generation duration options across gallery, Shot Director, and dialogs', () => {
    const gallery = readSource(GALLERY)
    const consoleSrc = readSource(CONSOLE)
    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    const videoEditDialog = readSource('src/components/vision/scene-production/VideoEditingDialogV2.tsx')
    const promptBuilder = readSource('src/components/vision/scene-production/SegmentPromptBuilder.tsx')
    const geminiStudioClient = readSource('src/lib/gemini/geminiStudioVideoClient.ts')

    expect(gallery).toContain("generationMode === 'creative' ? [5, 10, 15] : [4, 6, 8, 10, 15]")
    expect(consoleSrc).toContain("videoGenerationMode === 'creative' ? [5, 10, 15] : [4, 6, 8, 10, 15]")
    expect(scriptPanel).toContain('? [5, 10, 15]')
    expect(scriptPanel).toContain(': [4, 6, 8, 10, 15]')
    expect(videoEditDialog).toContain('<SelectItem value="15">15s</SelectItem>')
    expect(promptBuilder).toContain('[4, 6, 8, 10, 15].includes(segmentDuration)')
    expect(promptBuilder).toContain('<SelectItem value="15">15 seconds (max)</SelectItem>')
    expect(geminiStudioClient).toContain('clampOmniDurationForMethod(')
  })
})

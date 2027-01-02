'use client'

import { useCallback, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Clapperboard, Copy } from 'lucide-react'
import { toast } from 'sonner'
import {
  BeatDirectorDialog,
  type ShotDirectorTargetSurface,
} from '@/components/vision/BeatDirectorDialog'
import { BeatExcludeToggle } from '@/components/vision/BeatExcludeToggle'
import { composeBeatAudioDirection } from '@/lib/audio/syncBeatAudioDirection'
import {
  filterCastInFrameByVisualStaging,
  getSceneBeats,
  stripSpokenDeliveryClause,
} from '@/lib/script/beatMigration'
import type {
  BeatDirection,
  BeatDirectionTransition,
  BeatReferenceSelection,
  SceneBeat,
} from '@/lib/script/segmentTypes'
import type { StillDirectorPatch } from '@/lib/intelligence/beat-still-director-fallback'
import {
  markFlowDirectorShotFixAppliedOnScene,
  resolveFlowDirectorShotFixForBeat,
} from '@/lib/intelligence/scene-video-reviewer-types'
import {
  compileBeatVideoPromptFromDirection,
  resolveBeatClipDirection,
} from '@/lib/scene/beatVideoPromptCompiler'
import { parsePersistedMusicCues, resolveBeatMusicCue } from '@/lib/script/sceneMusicCues'
import {
  composeBeatActionFraming,
  composePersistedBeatStillPrompt,
} from '@/lib/intelligence/beat-sequence-planner-fallback'
import type { ProjectLookbook } from '@/lib/intelligence/project-lookbook-fallback'
import {
  resolveBeatElementSelection,
} from '@/lib/vision/resolveBeatVideoReferences'
import {
  alignDirectionToConnectedObjects,
  connectCharacterReference,
  connectLocationReference,
  connectObjectReference,
  disconnectCharacterReference,
  disconnectObjectReference,
  selectCharacterWardrobe as selectCharacterWardrobeConnection,
} from '@/lib/vision/beatReferenceConnections'
import { applyBeatDirectionSelections } from '@/lib/vision/applyBeatDirectionSelection'
import {
  saveDirectorPatchToScenes,
  selectionFromBeat,
  stripPromptOverrides,
} from '@/lib/vision/saveBeatDirection'
import {
  frameEditReferenceKeys,
  listAllFrameEditCharacterReferences,
  listFrameEditLocationStills,
  resolveFrameEditCharacterReferences,
} from '@/lib/vision/resolveFrameEditCharacterReferences'
import type { LocationReference, VisualReference } from '@/types/visionReferences'
import type { DetailedSceneDirection } from '@/types/scene-direction'

export interface BeatDirectionEditorProps {
  beat: SceneBeat
  sceneIdx: number
  scenes: any[]
  script: any
  onScriptChange?: (script: any) => void | Promise<void>
  readOnly?: boolean
  className?: string
  /**
   * The project's locked art style and lookbook.
   *
   * Saving direction recomposes the beat's still prompt, and composing it here
   * without what the Frame Agent composes with left the same beat holding a
   * different prompt depending on which path wrote it last.
   */
  promptComposition?: {
    artStyleAnchor?: string
    lookbook?: ProjectLookbook
  }
  /** Library rows the beat can attach. Identity is `referenceImage`. */
  characters?: DirectionCharacter[]
  locationReferences?: DirectionLocation[]
  objectReferences?: DirectionObject[]
  /** `board` is the open Direction-tab layout. `accordion` stays collapsed until opened. `dialog` mounts only Direct Beat. */
  layout?: 'accordion' | 'board' | 'dialog'
  projectId?: string
  /** Controlled Direct Beat dialog. Used by the Clips tab, where this editor is dialog-only. */
  directorOpen?: boolean
  onDirectorOpenChange?: (open: boolean) => void
  /** Open Direct Shot with Safety already checked. */
  initialSafety?: boolean
  /** Pre-fill Direct Shot direction note (e.g. from Scene Video Reviewer). */
  initialInstruction?: string
  /** Pre-load Direct Shot patch preview (e.g. from Scene Video Reviewer). */
  initialPatch?: StillDirectorPatch | null
  /** Which stage surface opened Shot Director ('still' | 'action-start' | 'end' | 'clip'). */
  targetSurface?: ShotDirectorTargetSurface
  /** Current rendered frame image URL when opened on a Still / Start Frame / End Frame. */
  currentFrameImageUrl?: string | null
  /** Persist a surgically refined frame image as a new version without slot-machine regeneration. */
  onSaveEditedFrame?: (newImageUrl: string) => void | Promise<void>
  /** Save direction and immediately shoot the frame or render the clip. */
  onSaveAndGenerate?: () => void | Promise<void>
  /** Active video conditioning target ('reference' | 'frame') for clip prompt preview. */
  clipTargetMethod?: 'reference' | 'frame'
  /** Optional per-shot clip duration control when opened from Clips. */
  clipDurationSeconds?: number
  clipDurationOptions?: number[]
  onChangeClipDuration?: (seconds: number) => void
  /** Aspect ratio for surgical frame refinement. */
  aspectRatio?: '16:9' | '9:16' | '1:1' | '4:3' | '3:4'
  /** Active language code for matching language-specific FlowDirector shot diagnostics. */
  selectedLanguage?: string
}

export interface DirectionCharacter {
  id?: string
  name: string
  referenceImage?: string
  type?: string
  defaultWardrobe?: string
  wardrobes?: Array<{
    id: string
    name: string
    description?: string
    accessories?: string
    previewImageUrl?: string
    fullBodyUrl?: string
    headshotUrl?: string
    combinedCharacterRefUrl?: string
    sceneNumbers?: number[]
    isDefault?: boolean
  }>
}

export interface DirectionLocation {
  id: string
  location?: string
  name?: string
  imageUrl?: string
  sceneNumbers?: number[]
  versions?: Array<{ id: string; name: string; imageUrl?: string }>
}

export interface DirectionObject {
  id: string
  name: string
  imageUrl?: string
  sceneNumbers?: number[]
}

const TRANSITION_LABEL: Record<BeatDirectionTransition, string> = {
  CUT: 'Cut',
  CONTINUE: 'Continue',
  DISSOLVE: 'Dissolve',
  FADE: 'Fade',
  MATCH_CUT: 'Match cut',
}

const DIRECTION_TILE_ACCENT: Record<string, { border: string; label: string }> = {
  Still: { border: 'border-cyan-500/50', label: 'text-cyan-300' },
  'Start Frame': { border: 'border-cyan-500/50', label: 'text-cyan-300' },
  'Clip Action (10s)': { border: 'border-sky-500/50', label: 'text-sky-300' },
  'End Frame': { border: 'border-indigo-500/50', label: 'text-indigo-300' },
  Camera: { border: 'border-sky-500/50', label: 'text-sky-300' },
  Cast: { border: 'border-violet-500/50', label: 'text-violet-300' },
  Blocking: { border: 'border-amber-500/50', label: 'text-amber-300' },
  Emotion: { border: 'border-rose-500/50', label: 'text-rose-300' },
  Gaze: { border: 'border-teal-500/50', label: 'text-teal-300' },
  Lighting: { border: 'border-yellow-500/50', label: 'text-yellow-300' },
  Interaction: { border: 'border-orange-500/50', label: 'text-orange-300' },
  Audio: { border: 'border-emerald-500/50', label: 'text-emerald-300' },
  Props: { border: 'border-indigo-500/50', label: 'text-indigo-300' },
  'Audio direction': { border: 'border-emerald-500/50', label: 'text-emerald-300' },
  'Still direction': { border: 'border-cyan-500/50', label: 'text-cyan-300' },
  'Clip direction': { border: 'border-sky-500/50', label: 'text-sky-300' },
}

function DirectionTile({
  label,
  value,
  copyable = false,
  copyToastLabel = 'Prompt copied',
  copyButtonTitle = 'Copy prompt for Google AI Studio',
}: {
  label: string
  value?: string
  copyable?: boolean
  copyToastLabel?: string
  copyButtonTitle?: string
}) {
  const [copied, setCopied] = useState(false)
  if (!value?.trim()) return null
  const accent = DIRECTION_TILE_ACCENT[label] ?? {
    border: 'border-slate-600/60',
    label: 'text-slate-400',
  }
  const handleCopy = () => {
    const trimmed = value.trim()
    if (!trimmed) return
    void navigator.clipboard.writeText(trimmed).then(() => {
      setCopied(true)
      toast.success(copyToastLabel)
      window.setTimeout(() => setCopied(false), 2000)
    })
  }
  return (
    <div className={`min-w-0 rounded-md border bg-slate-900/50 px-2.5 py-2 ${accent.border}`}>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${accent.label}`}>{label}</p>
        {copyable && (
          <button
            type="button"
            className="inline-flex h-6 items-center gap-1 rounded border border-slate-600/60 px-2 text-[10px] text-slate-300 hover:bg-slate-800/70"
            title={copyButtonTitle}
            onClick={handleCopy}
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Copy prompt
              </>
            )}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs leading-relaxed text-slate-200">{value}</p>
    </div>
  )
}

function ReferenceChip({ name, imageUrl }: { name: string; imageUrl?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-md border border-slate-700/70 bg-slate-900/50 px-2 py-1 text-xs text-slate-200">
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-6 w-6 shrink-0 rounded object-cover bg-slate-800" />
      ) : (
        <span className="h-6 w-6 shrink-0 rounded bg-slate-800" />
      )}
      <span className="truncate">{name}</span>
    </span>
  )
}

function summarizeDirection(direction: BeatDirection | undefined): string {
  if (!direction) return 'No shot direction yet — click to add'
  const parts = [direction.shotType, direction.cameraAngle, direction.cameraMovement].filter(Boolean)
  return parts.join(' • ') || 'Direction saved (expand to view)'
}

export function BeatDirectionEditor({
  beat,
  sceneIdx,
  scenes,
  script,
  onScriptChange,
  readOnly,
  className,
  promptComposition,
  characters = [],
  locationReferences = [],
  objectReferences = [],
  layout = 'accordion',
  projectId,
  directorOpen: directorOpenProp,
  onDirectorOpenChange,
  initialSafety = false,
  initialInstruction,
  initialPatch,
  targetSurface,
  currentFrameImageUrl,
  onSaveEditedFrame,
  onSaveAndGenerate,
  clipTargetMethod,
  clipDurationSeconds,
  clipDurationOptions,
  onChangeClipDuration,
  aspectRatio = '16:9',
  selectedLanguage = 'en',
}: BeatDirectionEditorProps) {
  const [expanded, setExpanded] = useState(layout === 'board')
  const [directorOpenInternal, setDirectorOpenInternal] = useState(false)
  const directorOpen = directorOpenProp ?? directorOpenInternal
  const setDirectorOpen = (open: boolean) => {
    onDirectorOpenChange?.(open)
    if (directorOpenProp === undefined) setDirectorOpenInternal(open)
  }
  const open = layout === 'board' || expanded
  const direction = beat.beatDirection
  const summary = useMemo(() => summarizeDirection(direction), [direction])
  const [promptsOpen, setPromptsOpen] = useState(false)
  const sceneRecord = scenes[sceneIdx] as Record<string, unknown> | undefined
  const flowDirectorFix = useMemo(
    () =>
      resolveFlowDirectorShotFixForBeat({
        scene: sceneRecord,
        beatId: beat.beatId,
        shotNumber: (beat.sequenceIndex ?? 0) + 1,
        language: selectedLanguage,
      }),
    [sceneRecord, beat.beatId, beat.sequenceIndex, selectedLanguage]
  )
  const effectiveInitialInstruction = initialInstruction?.trim()
    ? initialInstruction
    : flowDirectorFix && !flowDirectorFix.applied
      ? flowDirectorFix.instruction
      : ''
  const effectiveInitialPatch =
    initialPatch ??
    (flowDirectorFix && !flowDirectorFix.applied ? flowDirectorFix.patch ?? null : null)
  const sceneDirection = (sceneRecord?.sceneDirection ??
    sceneRecord?.detailedDirection ??
    null) as DetailedSceneDirection | null

  const audioPreview = useMemo(() => {
    if (direction?.audioDirection?.trim()) return direction.audioDirection.trim()
    return composeBeatAudioDirection(beat)
  }, [beat, direction?.audioDirection])

  const framePreview = useMemo(() => {
    if (direction?.framePrompt?.trim()) return direction.framePrompt.trim()
    const stripped: SceneBeat = { ...beat, beatDirection: stripPromptOverrides(beat.beatDirection) }
    return (
      composePersistedBeatStillPrompt({
        beat: stripped,
        sceneIndex: sceneIdx,
        artStyleAnchor: promptComposition?.artStyleAnchor,
        lookbook: promptComposition?.lookbook,
      }) ||
      beat.storyboardImagePrompt?.trim() ||
      composeBeatActionFraming(stripped)
    )
  }, [beat, direction?.framePrompt, sceneIdx, promptComposition])

  const { previousBeat, beatMusicCue } = useMemo(() => {
    const beats = getSceneBeats(sceneRecord ?? {})
    const index = beats.findIndex((entry) => entry.beatId === beat.beatId)
    const cue = resolveBeatMusicCue(
      parsePersistedMusicCues(sceneRecord?.sceneMusicCues, beats),
      index
    )
    return {
      previousBeat: index > 0 ? beats[index - 1] : undefined,
      beatMusicCue: cue,
    }
  }, [sceneRecord, beat.beatId])

  const clipDirection = useMemo(
    () =>
      resolveBeatClipDirection(beat, sceneDirection, {
        ...(beatMusicCue ? { musicCue: beatMusicCue } : {}),
      }),
    [beat, sceneDirection, beatMusicCue]
  )

  const videoPreview = useMemo(() => {
    return compileBeatVideoPromptFromDirection(beat, sceneDirection, {
      previousBeat,
      artStyleId: promptComposition?.artStyleAnchor,
      ...(clipTargetMethod ? { targetMethod: clipTargetMethod } : {}),
      ...(beatMusicCue ? { musicCue: beatMusicCue } : {}),
    }).prompt
  }, [
    beat,
    previousBeat,
    sceneDirection,
    promptComposition?.artStyleAnchor,
    clipTargetMethod,
    beatMusicCue,
  ])

  const resolvedSelection = useMemo(
    () =>
      resolveBeatElementSelection({
        scene: sceneRecord ?? {},
        beat,
        sceneIndex: sceneIdx,
        projectCharacters: characters,
        locationReferences: locationReferences as LocationReference[],
        objectReferences: objectReferences as VisualReference[],
      }),
    [sceneRecord, beat, sceneIdx, characters, locationReferences, objectReferences]
  )
  const referenceSelection = useMemo(
    () => selectionFromBeat(beat, resolvedSelection, characters),
    [beat, resolvedSelection, characters]
  )

  const sceneNumber =
    (typeof sceneRecord?.scene_number === 'number' ? sceneRecord.scene_number : undefined) ??
    (typeof sceneRecord?.sceneNumber === 'number' ? sceneRecord.sceneNumber : undefined) ??
    sceneIdx + 1

  const writeConnection = (
    updates: Array<{
      sceneIndex: number
      beatId: string
      direction: BeatDirection | undefined
      referenceSelection: BeatReferenceSelection
    }>,
    options?: { rebuildPrompts?: boolean }
  ) => {
    if (!onScriptChange || readOnly) return
    const nextScenes = applyBeatDirectionSelections(scenes, updates, {
      artStyleAnchor: promptComposition?.artStyleAnchor,
      lookbook: promptComposition?.lookbook,
      rebuildPrompts: options?.rebuildPrompts,
    })
    onScriptChange({
      ...script,
      script: {
        ...script.script,
        scenes: nextScenes,
      },
    })
  }

  const namesForSelection = (selection: BeatReferenceSelection): string[] =>
    selection.objectRefIds
      .map((id) => objectReferences.find((object) => object.id === id)?.name?.trim())
      .filter((name): name is string => !!name)

  const directionAlignedToSelection = (
    nextDirection: BeatDirection | undefined,
    selection: BeatReferenceSelection
  ): BeatDirection | undefined =>
    alignDirectionToConnectedObjects(nextDirection, namesForSelection(selection)) ?? nextDirection

  const markBeatFlowDirectorApplied = () => {
    if (!onScriptChange || !Array.isArray(scenes) || !scenes[sceneIdx]) return
    const nextScenes = [...scenes]
    nextScenes[sceneIdx] = markFlowDirectorShotFixAppliedOnScene(
      nextScenes[sceneIdx],
      beat.beatId,
      selectedLanguage
    )
    void onScriptChange({
      ...script,
      script: script?.script
        ? { ...script.script, scenes: nextScenes }
        : undefined,
      ...(script?.script ? {} : { scenes: nextScenes }),
    })
  }

  const saveDirectionPreview = (
    patch: StillDirectorPatch,
    options?: {
      allowUnboundReferences?: boolean
      policyCompliance?: boolean
      physicalRealism?: boolean
      productionLane?: import('@/lib/script/klingActionDirectives').BeatProductionLane | null
      klingReason?: import('@/lib/script/klingActionDirectives').BeatKlingReason | null
      targetDurationSeconds?: number | null
    }
  ) => {
    if (!onScriptChange) return
    const updatedScenes = saveDirectorPatchToScenes({
      scenes,
      sceneIdx,
      beatId: beat.beatId,
      patch,
      referenceSelection,
      characters,
      objectReferences,
      promptComposition,
      allowUnboundReferences: options?.allowUnboundReferences,
      policyCompliance: options?.policyCompliance,
      physicalRealism: options?.physicalRealism,
      productionLane: options?.productionLane,
      klingReason: options?.klingReason,
      targetDurationSeconds: options?.targetDurationSeconds,
      flowDirectorAppliedAt: flowDirectorFix ? new Date().toISOString() : undefined,
    })
    if (updatedScenes[sceneIdx]) {
      updatedScenes[sceneIdx] = markFlowDirectorShotFixAppliedOnScene(
        updatedScenes[sceneIdx],
        beat.beatId,
        selectedLanguage
      )
    }
    return onScriptChange({
      ...script,
      script: {
        ...script.script,
        scenes: updatedScenes,
      },
    })
  }

  const connectedCast = characters.filter(
    (character) =>
      character.type !== 'narrator' &&
      (referenceSelection.characterIds.includes(character.id || '') ||
        referenceSelection.characterIds.includes(character.name))
  )

  const toggleCharacter = (character: DirectionCharacter, connect: boolean) => {
    const resolvedAt = new Date().toISOString()
    const connectedCharacterNames = connectedCast.map((entry) => entry.name)
    const next = connect
      ? connectCharacterReference({
          direction,
          selection: referenceSelection,
          characterId: character.id || character.name,
          characterName: character.name,
          connectedCharacterNames,
          resolvedAt,
        })
      : disconnectCharacterReference({
          direction,
          selection: referenceSelection,
          characterId: character.id || character.name,
          characterName: character.name,
          connectedCharacterNames,
          resolvedAt,
        })
    writeConnection(
      [
        {
          sceneIndex: sceneIdx,
          beatId: beat.beatId,
          direction: directionAlignedToSelection(next.direction, next.selection),
          referenceSelection: next.selection,
        },
      ],
      { rebuildPrompts: true }
    )
  }

  const selectCharacterWardrobe = (
    character: DirectionCharacter,
    wardrobeId: string | null
  ) => {
    const resolvedAt = new Date().toISOString()
    const connectedCharacterNames = connectedCast.map((entry) => entry.name)
    const next = selectCharacterWardrobeConnection({
      direction,
      selection: referenceSelection,
      characterId: character.id || character.name,
      characterName: character.name,
      wardrobeId,
      connectedCharacterNames,
      resolvedAt,
    })
    writeConnection(
      [
        {
          sceneIndex: sceneIdx,
          beatId: beat.beatId,
          direction: directionAlignedToSelection(next.direction, next.selection),
          referenceSelection: next.selection,
        },
      ],
      { rebuildPrompts: true }
    )
  }

  const toggleObject = (object: DirectionObject, connect: boolean) => {
    const resolvedAt = new Date().toISOString()
    const next = connect
      ? connectObjectReference({
          direction,
          selection: referenceSelection,
          objectId: object.id,
          objectName: object.name,
          resolvedAt,
        })
      : disconnectObjectReference({
          direction,
          selection: referenceSelection,
          objectId: object.id,
          objectName: object.name,
          resolvedAt,
        })
    writeConnection(
      [
        {
          sceneIndex: sceneIdx,
          beatId: beat.beatId,
          direction: directionAlignedToSelection(next.direction, next.selection),
          referenceSelection: next.selection,
        },
      ],
      { rebuildPrompts: true }
    )
  }

  const selectLocation = (locationRefId: string | null, locationVersionId: string | null) => {
    writeConnection([
      {
        sceneIndex: sceneIdx,
        beatId: beat.beatId,
        direction,
        referenceSelection: connectLocationReference(
          referenceSelection,
          locationRefId,
          locationVersionId,
          new Date().toISOString()
        ),
      },
    ])
  }

  const castInFrame = useMemo(() => filterCastInFrameByVisualStaging(direction), [direction])
  const beatProse =
    beat.kind === 'action'
      ? beat.actionDescription?.trim()
      : beat.line?.trim() || beat.actionDescription?.trim()
  const cameraChips = [
    direction?.shotType,
    direction?.cameraAngle,
    direction?.cameraMovement,
    direction?.transition ? TRANSITION_LABEL[direction.transition] : undefined,
    direction?.physicalRealism ? 'Physical realism' : undefined,
  ].filter((value): value is string => !!value?.trim())
  const connectedLocation = locationReferences.find(
    (location) => location.id === referenceSelection.locationRefId
  )
  const connectedObjects = objectReferences.filter((object) =>
    referenceSelection.objectRefIds.includes(object.id)
  )
  const hasReferences =
    connectedCast.length > 0 || !!connectedLocation || connectedObjects.length > 0
  const hasStructuredDirection =
    cameraChips.length > 0 ||
    !!direction?.frozenMoment?.trim() ||
    !!direction?.startFrame?.trim() ||
    !!direction?.clipAction?.trim() ||
    !!direction?.endFrame?.trim() ||
    !!direction?.blocking?.trim() ||
    !!direction?.emotion?.trim() ||
    !!direction?.gaze?.trim() ||
    !!direction?.lightingAccent?.trim() ||
    !!direction?.propInteraction?.trim() ||
    !!direction?.audioCue?.trim() ||
    !!direction?.audioDirection?.trim() ||
    !!beat.voiceDirection?.trim() ||
    (direction?.keyProps?.length ?? 0) > 0 ||
    castInFrame !== undefined

  const directButton = (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20 hover:border-cyan-400/60 transition-colors"
      onClick={() => setDirectorOpen(true)}
    >
      <Clapperboard className="w-3.5 h-3.5 text-cyan-300" />
      Shot Director
    </button>
  )

  const frameEditCharacterReferences = useMemo(() => {
    if (!currentFrameImageUrl) return undefined
    const allRefs = listAllFrameEditCharacterReferences({
      scene: sceneRecord ?? {},
      sceneIndex: sceneIdx,
      characters: characters as unknown as Record<string, unknown>[],
      characterWardrobes: resolvedSelection.characterWardrobes,
    })
    return allRefs
  }, [currentFrameImageUrl, sceneRecord, sceneIdx, characters, resolvedSelection.characterWardrobes])

  const defaultSelectedCharRefKeys = useMemo(() => {
    if (!currentFrameImageUrl) return undefined
    const beatRefs = resolveFrameEditCharacterReferences({
      editingFrame: {
        kind: 'beat',
        sceneIndex: sceneIdx,
        beatId: beat.beatId,
        imageUrl: currentFrameImageUrl,
      },
      scene: sceneRecord ?? {},
      sceneIndex: sceneIdx,
      characters: characters as unknown as Record<string, unknown>[],
      locationReferences: locationReferences as LocationReference[],
      objectReferences: objectReferences as never,
    })
    return frameEditReferenceKeys(beatRefs)
  }, [
    currentFrameImageUrl,
    sceneIdx,
    beat.beatId,
    sceneRecord,
    characters,
    locationReferences,
    objectReferences,
  ])

  const frameEditLocationStills = useMemo(
    () =>
      currentFrameImageUrl
        ? listFrameEditLocationStills(locationReferences as LocationReference[])
        : undefined,
    [currentFrameImageUrl, locationReferences]
  )

  const defaultSelectedLocationIds = useMemo(
    () => (referenceSelection.locationRefId ? [referenceSelection.locationRefId] : undefined),
    [referenceSelection.locationRefId]
  )

  const directorDialog = (
    <BeatDirectorDialog
      open={directorOpen}
      onOpenChange={setDirectorOpen}
      beat={beat}
      sceneNumber={sceneNumber}
      sceneIndex={sceneIdx}
      scenes={scenes}
      projectId={projectId}
      readOnly={readOnly}
      characters={characters}
      locationReferences={locationReferences}
      objectReferences={objectReferences}
      referenceSelection={referenceSelection}
      onSaveDirection={saveDirectionPreview}
      onSaveAndGenerate={onSaveAndGenerate}
      targetSurface={targetSurface}
      currentFrameImageUrl={currentFrameImageUrl}
      onSaveEditedFrame={onSaveEditedFrame}
      aspectRatio={aspectRatio}
      frameEditCharacterReferences={frameEditCharacterReferences}
      defaultSelectedCharRefKeys={defaultSelectedCharRefKeys}
      frameEditLocationStills={frameEditLocationStills}
      defaultSelectedLocationIds={defaultSelectedLocationIds}
      defaultSelectedPropIds={referenceSelection.objectRefIds}
      compiledStillPrompt={framePreview}
      compiledClipPrompt={videoPreview}
      clipDurationSeconds={clipDurationSeconds}
      clipDurationOptions={clipDurationOptions}
      onChangeClipDuration={onChangeClipDuration}
      onToggleCharacter={toggleCharacter}
      onSelectCharacterWardrobe={selectCharacterWardrobe}
      onToggleObject={toggleObject}
      onSelectLocation={selectLocation}
      initialSafety={initialSafety}
      initialInstruction={effectiveInitialInstruction}
      initialPatch={effectiveInitialPatch}
      flowDirectorFix={flowDirectorFix}
      onFlowDirectorApplied={markBeatFlowDirectorApplied}
    />
  )

  if (layout === 'dialog') return directorDialog

  return (
    <div
      className={
        layout === 'board'
          ? `rounded-lg border border-slate-700/50 bg-slate-950/40 ${className ?? ''}`
          : `rounded-md border border-gray-700/60 bg-black/20 ${className ?? ''}`
      }
    >
      {layout === 'accordion' ? (
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="min-w-0 flex-1 flex items-center justify-between gap-2 text-left"
            aria-expanded={expanded}
          >
            <span className="flex items-center gap-2 text-[11px] uppercase tracking-wide text-gray-400">
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              Direction
            </span>
            <span className="text-xs text-gray-300 truncate">{summary}</span>
          </button>
          <BeatExcludeToggle
            beat={beat}
            sceneIdx={sceneIdx}
            scenes={scenes}
            script={script}
            onScriptChange={onScriptChange}
            readOnly={readOnly}
          />
          {directButton}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 px-3 pt-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400/80">
            Shot description
          </p>
          <div className="flex items-center gap-2">
            <BeatExcludeToggle
              beat={beat}
              sceneIdx={sceneIdx}
              scenes={scenes}
              script={script}
              onScriptChange={onScriptChange}
              readOnly={readOnly}
            />
            {directButton}
          </div>
        </div>
      )}
      {directorDialog}

      {open && (
        <div className={layout === 'board' ? 'space-y-3 px-3 pb-3' : 'space-y-3 px-3 pb-3 pt-1'}>
          {flowDirectorFix && !flowDirectorFix.applied && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/35 bg-amber-950/25 px-2.5 py-2 text-xs text-amber-100">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                  FlowDirector Fix Pre-Populated · Score {flowDirectorFix.score}/100
                </p>
                <p className="text-[11px] leading-snug text-slate-200 line-clamp-2">
                  {flowDirectorFix.instruction}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDirectorOpen(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-teal-500/40 bg-teal-950/60 px-2.5 py-1 text-[11px] font-medium text-teal-200 hover:bg-teal-900/60"
              >
                <Clapperboard className="h-3 w-3" />
                Open Shot Director
              </button>
            </div>
          )}
          {beatProse ? (
            <p className="text-sm leading-relaxed text-slate-200">{beatProse}</p>
          ) : !hasStructuredDirection ? (
            <p className="text-sm leading-relaxed text-slate-400">
              No direction yet. Use Shot Director to describe the shot.
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <DirectionTile
              label="Still"
              value={stripSpokenDeliveryClause(direction?.frozenMoment || direction?.startFrame)}
            />
            <DirectionTile
              label="Start Frame"
              value={stripSpokenDeliveryClause(
                direction?.startFrame ||
                  (hasStructuredDirection ? clipDirection.startFrame : undefined)
              )}
            />
            <DirectionTile
              label="Clip Action (10s)"
              value={stripSpokenDeliveryClause(
                direction?.clipAction ||
                  (hasStructuredDirection ? clipDirection.clipAction : undefined)
              )}
            />
            <DirectionTile label="Camera" value={cameraChips.join(' • ')} />
            <DirectionTile
              label="Cast"
              value={
                castInFrame === undefined
                  ? hasStructuredDirection
                    ? 'Cast follows the shot text.'
                    : undefined
                  : castInFrame.length === 0
                    ? 'No one on camera.'
                    : castInFrame.join(', ')
              }
            />
            <DirectionTile label="Blocking" value={direction?.blocking} />
            <DirectionTile
              label="Emotion"
              value={
                direction?.emotion || (hasStructuredDirection ? clipDirection.emotion : undefined)
              }
            />
            <DirectionTile
              label="End Frame"
              value={
                direction?.endFrame || (hasStructuredDirection ? clipDirection.endFrame : undefined)
              }
            />
            <DirectionTile label="Gaze" value={direction?.gaze} />
            <DirectionTile label="Lighting" value={direction?.lightingAccent} />
            <DirectionTile label="Interaction" value={direction?.propInteraction} />
            <DirectionTile
              label="Audio"
              value={direction?.audioCue || direction?.audioDirection || beat.voiceDirection}
            />
            <DirectionTile label="Props" value={direction?.keyProps?.filter(Boolean).join(', ')} />
          </div>

          {hasReferences && (
            <div className="space-y-1.5 rounded-md border border-zinc-500/50 bg-slate-900/50 px-2.5 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-300">References</p>
              <div className="flex flex-wrap gap-2">
                {connectedCast.map((character) => {
                  const charIdLower = (character.id || '').trim().toLowerCase()
                  const charNameLower = character.name.trim().toLowerCase()
                  const resolvedWardrobeId = resolvedSelection.characterWardrobes.find((cw) => {
                    const k = cw.characterId.trim().toLowerCase()
                    return (Boolean(charIdLower) && k === charIdLower) || k === charNameLower
                  })?.wardrobeId
                  const activeWardrobe = resolvedWardrobeId
                    ? character.wardrobes?.find((w) => w.id === resolvedWardrobeId)
                    : undefined
                  const chipImageUrl =
                    activeWardrobe?.previewImageUrl ||
                    activeWardrobe?.fullBodyUrl ||
                    activeWardrobe?.headshotUrl ||
                    activeWardrobe?.combinedCharacterRefUrl ||
                    character.referenceImage
                  return (
                    <ReferenceChip
                      key={character.id || character.name}
                      name={
                        activeWardrobe?.name
                          ? `${character.name} · ${activeWardrobe.name}`
                          : character.name
                      }
                      imageUrl={chipImageUrl}
                    />
                  )
                })}
                {connectedLocation && (
                  <ReferenceChip
                    name={connectedLocation.location || connectedLocation.name || 'Location'}
                    imageUrl={connectedLocation.imageUrl}
                  />
                )}
                {connectedObjects.map((object) => (
                  <ReferenceChip key={object.id} name={object.name} imageUrl={object.imageUrl} />
                ))}
              </div>
            </div>
          )}

          <div className="border-t border-slate-800 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 hover:text-slate-200"
                onClick={() => setPromptsOpen((prev) => !prev)}
                aria-expanded={promptsOpen}
              >
                {promptsOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                Audio, still, and clip direction
              </button>
              <div className="flex flex-wrap items-center gap-1.5">
                {audioPreview?.trim() && (
                  <button
                    type="button"
                    className="inline-flex h-6 items-center gap-1 rounded border border-slate-700 px-2 text-[10px] text-slate-300 hover:bg-slate-800/70"
                    title="Copy audio direction for Google AI Studio"
                    onClick={() => {
                      void navigator.clipboard.writeText(audioPreview.trim()).then(() => {
                        toast.success('Audio direction copied')
                      })
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    Copy audio direction
                  </button>
                )}
                {framePreview?.trim() && (
                  <button
                    type="button"
                    className="inline-flex h-6 items-center gap-1 rounded border border-slate-700 px-2 text-[10px] text-slate-300 hover:bg-slate-800/70"
                    title="Copy still prompt for Google AI Studio"
                    onClick={() => {
                      void navigator.clipboard.writeText(framePreview.trim()).then(() => {
                        toast.success('Still prompt copied')
                      })
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    Copy still prompt
                  </button>
                )}
                {videoPreview?.trim() && (
                  <button
                    type="button"
                    className="inline-flex h-6 items-center gap-1 rounded border border-slate-700 px-2 text-[10px] text-slate-300 hover:bg-slate-800/70"
                    title="Copy clip prompt for Google AI Studio"
                    onClick={() => {
                      void navigator.clipboard.writeText(videoPreview.trim()).then(() => {
                        toast.success('Clip prompt copied')
                      })
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    Copy clip prompt
                  </button>
                )}
              </div>
            </div>
            {promptsOpen && (
              <div className="mt-2 space-y-3">
                <DirectionTile
                  label="Audio direction"
                  value={audioPreview}
                  copyable
                  copyToastLabel="Audio direction copied"
                  copyButtonTitle="Copy audio direction for Google AI Studio"
                />
                <DirectionTile
                  label="Still direction"
                  value={framePreview}
                  copyable
                  copyToastLabel="Still prompt copied"
                  copyButtonTitle="Copy still prompt for Google AI Studio"
                />
                <DirectionTile
                  label="Clip direction"
                  value={videoPreview}
                  copyable
                  copyToastLabel="Clip prompt copied"
                  copyButtonTitle="Copy clip prompt for Google AI Studio"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

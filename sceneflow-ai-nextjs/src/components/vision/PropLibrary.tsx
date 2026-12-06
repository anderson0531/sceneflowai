'use client'

import React, { useState, useMemo, useCallback, useEffect } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import {
  Package,
  Camera,
  ChevronDown,
  ChevronUp,
  Zap,
  Wand2,
  Clapperboard,
  Settings2,
  Upload,
  Download,
  Maximize2,
  Trash2,
  Edit,
  Image as ImageIcon,
  Loader2,
  Plus,
  Sparkles,
  Pin,
  Eye,
  EyeOff,
  Check,
  X,
  GripVertical,
} from 'lucide-react'
import { toast } from 'sonner'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { saveImageFile } from '@/lib/download/saveFile'
import type {
  ObjectCategory,
  ObjectImportance,
  PropVersion,
  PropVersionAppliesFrom,
  VisualReference,
} from '@/types/visionReferences'
import {
  DeferredImageSkeleton,
  isDeferredImageUrl,
  isDisplayableImageUrl,
} from '@/components/vision/DeferredImageSkeleton'
import { ReferenceSplitPane } from './ReferenceSplitPane'
import { ReferenceActionCue } from './ReferenceActionCue'
import { ReferenceStillDirectorDialog } from './ReferenceStillDirectorDialog'
import {
  DirectedPropVersionDialog,
  buildPropBeatOptionsFromScenes,
} from './DirectedPropVersionDialog'
import {
  formatReferenceActionCue,
  objectReferenceActions,
  type ReferenceActionItem,
} from '@/lib/vision/libraryKindAgents'
import { objectSceneNumbers } from '@/lib/vision/referenceLibraryLookup'
import { normalizeObjectName } from '@/lib/vision/objectBeatUsage'
import { buildObjectReferencePrompt } from '@/lib/vision/referenceExpressPrompts'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  appendDirectedPropVersion,
  buildPropVariationPrompt,
  patchPropVersion,
  removePropVersion,
  resolveAnchorForPropVersion,
  sortPropVersionsChronologically,
  withStaleDownstreamPropVersionsAfterVersionChange,
  withStalePropVersionsAfterBaseChange,
} from '@/lib/vision/propVersionResolve'

const CATEGORY_BADGE_STYLES: Record<ObjectCategory, { label: string; className: string }> = {
  prop: {
    label: 'PROP',
    className: 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30',
  },
  vehicle: {
    label: 'VEHICLE',
    className: 'bg-blue-500/20 text-blue-300 border border-blue-500/30',
  },
  'set-piece': {
    label: 'SET',
    className: 'bg-purple-500/20 text-purple-300 border border-purple-500/30',
  },
  costume: {
    label: 'COSTUME',
    className: 'bg-pink-500/20 text-pink-300 border border-pink-500/30',
  },
  technology: {
    label: 'TECH',
    className: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30',
  },
  other: {
    label: 'PROP',
    className: 'bg-slate-500/20 text-slate-300 border border-slate-500/30',
  },
}

function propVersionBusyKey(propId: string, versionId: string): string {
  return `${propId}:${versionId}`
}

/**
 * Icon overlay over prop base and variation stills, matching LocationStillOverlay.
 */
function PropStillOverlay({
  alwaysVisible = false,
  isGenerating,
  isUploading,
  showQuickGenerate,
  showPromptBuilder = false,
  showEdit,
  onQuickGenerate,
  onPromptBuilder,
  onDirector,
  onEdit,
  onUpload,
  onDownload,
}: {
  alwaysVisible?: boolean
  isGenerating: boolean
  isUploading: boolean
  showQuickGenerate: boolean
  showPromptBuilder?: boolean
  showEdit: boolean
  onQuickGenerate?: () => void
  onPromptBuilder?: () => void
  onDirector?: () => void
  onEdit?: () => void
  onUpload?: () => void
  onDownload?: () => void
}) {
  return (
    <div
      className={`absolute inset-0 z-10 bg-black/40 transition-opacity flex items-center justify-center gap-2.5 flex-wrap px-2 ${
        alwaysVisible ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
      }`}
    >
      {showQuickGenerate && onQuickGenerate && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onQuickGenerate()
              }}
              disabled={isGenerating || isUploading}
              className="p-2.5 bg-indigo-600/85 hover:bg-indigo-600 rounded-full transition-colors disabled:opacity-50"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 text-white animate-spin" />
              ) : (
                <Zap className="w-4 h-4 text-white" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent>Quick Generate / Regenerate</TooltipContent>
        </Tooltip>
      )}
      {showPromptBuilder && onPromptBuilder && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onPromptBuilder()
              }}
              disabled={isGenerating || isUploading}
              className="p-2.5 bg-amber-600/85 hover:bg-amber-600 rounded-full transition-colors disabled:opacity-50"
            >
              <Wand2 className="w-4 h-4 text-white" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Open Prompt Builder</TooltipContent>
        </Tooltip>
      )}
      {onDirector && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onDirector()
              }}
              disabled={isGenerating || isUploading}
              className="p-2.5 bg-teal-600/90 hover:bg-teal-500 rounded-full transition-colors disabled:opacity-50"
            >
              <Clapperboard className="w-4 h-4 text-white" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Director</TooltipContent>
        </Tooltip>
      )}
      {showEdit && onEdit && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onEdit()
              }}
              disabled={isGenerating || isUploading}
              className="p-2.5 bg-purple-600/85 hover:bg-purple-600 rounded-full transition-colors disabled:opacity-50"
            >
              <Settings2 className="w-4 h-4 text-white" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Edit Image</TooltipContent>
        </Tooltip>
      )}
      {onUpload && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onUpload()
              }}
              disabled={isUploading || isGenerating}
              className="p-2.5 bg-emerald-600/85 hover:bg-emerald-600 rounded-full transition-colors disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 text-white animate-spin" />
              ) : (
                <Upload className="w-4 h-4 text-white" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent>Upload Image</TooltipContent>
        </Tooltip>
      )}
      {onDownload && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onDownload()
              }}
              className="p-2.5 bg-sky-600/85 hover:bg-sky-600 rounded-full transition-colors"
              title="Download Image"
            >
              <Download className="w-4 h-4 text-white" />
            </button>
          </TooltipTrigger>
          <TooltipContent>Download Image</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

function DraggablePropCardShell({
  prop,
  isFocused,
  children,
}: {
  prop: VisualReference
  isFocused: boolean
  children: (dragHandleProps: {
    attributes: ReturnType<typeof useDraggable>['attributes']
    listeners: ReturnType<typeof useDraggable>['listeners']
  }) => React.ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `visual-reference-${prop.id}`,
    data: {
      referenceType: prop.type,
      referenceId: prop.id,
      name: prop.name,
      description: prop.description,
      imageUrl: prop.imageUrl,
    },
  })

  return (
    <div
      ref={setNodeRef}
      id={`object-reference-${prop.id}`}
      style={{
        transform: transform ? CSS.Translate.toString(transform) : undefined,
        opacity: isDragging ? 0.55 : 1,
      }}
      className={`rounded-lg border bg-gray-50 dark:bg-gray-800/50 overflow-hidden group transition-colors ${
        isFocused
          ? 'border-amber-400/80 ring-2 ring-amber-400/60'
          : 'border-gray-200 dark:border-gray-700'
      }`}
    >
      {children({ attributes, listeners })}
    </div>
  )
}

export interface PropLibraryProps {
  objectReferences: VisualReference[]
  /** Script scenes (with beats when available) for scene reference badges and variation beats */
  scenes?: Array<Record<string, unknown>>
  /** Precomputed beat count map keyed by `normalizeObjectName(name)` */
  objectBeatCounts?: Map<string, number>
  projectId?: string
  artStyle?: string
  screenplayContext?: {
    genre?: string
    tone?: string
    setting?: string
    logline?: string
    visualStyle?: string
  }
  /** 50/50 image | controls layout for Continuity Library dialog */
  splitLayout?: boolean
  /** Focused prop/variation from deep-link */
  focusTarget?: {
    objectId?: string
    versionId?: string
    nonce?: number
  } | null
  onRemoveProp?: (referenceId: string) => void
  onUpdateObjectReference?: (
    referenceId: string,
    patch: Partial<VisualReference>
  ) => void | Promise<void>
  onUpdateReferenceImage?: (
    type: 'scene' | 'object',
    referenceId: string,
    newImageUrl: string
  ) => void | Promise<void>
  onEditPropImage?: (imageUrl: string, referenceId: string, versionId?: string) => void
  onOpenObjectPromptDialog?: (reference: VisualReference) => void
  onOpenObjectDirector?: (reference: VisualReference) => void
}

export function PropLibrary({
  objectReferences,
  scenes = [],
  objectBeatCounts,
  projectId,
  artStyle,
  screenplayContext,
  splitLayout = false,
  focusTarget = null,
  onRemoveProp,
  onUpdateObjectReference,
  onUpdateReferenceImage,
  onEditPropImage,
  onOpenObjectPromptDialog,
  onOpenObjectDirector,
}: PropLibraryProps) {
  const [listVisible, setListVisible] = useState(true)
  const [expandedPropIds, setExpandedPropIds] = useState<Set<string>>(new Set())
  const [focusedPropId, setFocusedPropId] = useState<string | null>(null)
  const [focusedVersionId, setFocusedVersionId] = useState<string | null>(null)
  const [editingDescriptionId, setEditingDescriptionId] = useState<string | null>(null)
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [generatingKey, setGeneratingKey] = useState<string | null>(null)
  const [uploadingKey, setUploadingKey] = useState<string | null>(null)
  const [syncingPropId, setSyncingPropId] = useState<string | null>(null)
  const [directedProp, setDirectedProp] = useState<VisualReference | null>(null)
  const [directedSubmitting, setDirectedSubmitting] = useState(false)
  const [versionDirectorTarget, setVersionDirectorTarget] = useState<{
    propId: string
    versionId: string
  } | null>(null)
  const [previewModal, setPreviewModal] = useState<{
    title: string
    subtitle?: string
    imageUrl: string
  } | null>(null)

  const togglePropExpanded = useCallback((propId: string) => {
    setExpandedPropIds((prev) => {
      const next = new Set(prev)
      if (next.has(propId)) next.delete(propId)
      else next.add(propId)
      return next
    })
  }, [])

  const openPropAction = useCallback((propId: string, item: ReferenceActionItem) => {
    setListVisible(true)
    setExpandedPropIds((prev) => new Set(prev).add(propId))
    setFocusedPropId(propId)
    setFocusedVersionId(item.id === 'base' ? null : item.id)
  }, [])

  useEffect(() => {
    if (!focusedVersionId) return
    const el = document.getElementById(`prop-version-${focusedVersionId}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [focusedVersionId, expandedPropIds])

  useEffect(() => {
    if (!focusTarget?.objectId) return
    setListVisible(true)
    setExpandedPropIds((prev) => new Set(prev).add(focusTarget.objectId!))
    setFocusedPropId(focusTarget.objectId)
    setFocusedVersionId(focusTarget.versionId ?? null)
    const timer = setTimeout(() => {
      const targetId = focusTarget.versionId
        ? `prop-version-${focusTarget.versionId}`
        : `object-reference-${focusTarget.objectId}`
      document.getElementById(targetId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      })
    }, 60)
    return () => clearTimeout(timer)
  }, [focusTarget?.objectId, focusTarget?.versionId, focusTarget?.nonce])

  const propSceneNumbersMap = useMemo(() => {
    const map = new Map<string, number[]>()
    for (const prop of objectReferences) {
      map.set(prop.id, objectSceneNumbers(prop, scenes as any))
    }
    return map
  }, [objectReferences, scenes])

  const allExpanded =
    objectReferences.length > 0 &&
    objectReferences.every((p) => expandedPropIds.has(p.id))

  const handleToggleExpandAll = () => {
    if (!listVisible) {
      setListVisible(true)
      setExpandedPropIds(new Set(objectReferences.map((p) => p.id)))
      return
    }
    if (allExpanded) {
      setExpandedPropIds(new Set())
    } else {
      setExpandedPropIds(new Set(objectReferences.map((p) => p.id)))
    }
  }

  const persistPropBaseImage = useCallback(
    async (prop: VisualReference, imageUrl: string) => {
      if (onUpdateObjectReference && prop.versions?.length) {
        const updated = withStalePropVersionsAfterBaseChange({
          ...prop,
          imageUrl,
        })
        await onUpdateObjectReference(prop.id, {
          imageUrl,
          versions: updated.versions,
        })
        return
      }
      if (onUpdateReferenceImage) {
        await onUpdateReferenceImage('object', prop.id, imageUrl)
        return
      }
      if (onUpdateObjectReference) {
        await onUpdateObjectReference(prop.id, { imageUrl })
      }
    },
    [onUpdateObjectReference, onUpdateReferenceImage]
  )

  const handleQuickGenerateBase = useCallback(
    async (prop: VisualReference) => {
      if (!projectId) {
        toast.error('Project context missing')
        return
      }
      setGeneratingKey(prop.id)
      try {
        const response = await fetch('/api/vision/generate-object', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            artStyle,
            name: prop.name,
            description: prop.description || '',
            prompt: buildObjectReferencePrompt(prop, artStyle),
            category: prop.category || 'other',
          }),
        })
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || 'Failed to generate prop image')
        }
        await persistPropBaseImage(prop, data.imageUrl)
        toast.success(`Prop reference image updated for ${prop.name}`)
      } catch (error) {
        console.error('[PropLibrary] Quick generate base:', error)
        toast.error(error instanceof Error ? error.message : 'Generation failed')
      } finally {
        setGeneratingKey(null)
      }
    },
    [artStyle, persistPropBaseImage, projectId]
  )

  const handleUploadBaseImage = useCallback(
    async (prop: VisualReference, event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      if (!file || !projectId) return
      setUploadingKey(prop.id)
      try {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('projectId', projectId)
        formData.append('referenceId', prop.id)
        formData.append('referenceType', 'object')
        const response = await fetch('/api/reference/upload-image', {
          method: 'POST',
          body: formData,
        })
        if (!response.ok) throw new Error('Upload failed')
        const result = await response.json()
        await persistPropBaseImage(prop, result.imageUrl)
        toast.success('Prop image uploaded')
      } catch (error) {
        console.error('[PropLibrary] Upload base:', error)
        toast.error('Failed to upload image')
      } finally {
        setUploadingKey(null)
        event.target.value = ''
      }
    },
    [persistPropBaseImage, projectId]
  )

  const handleQuickGenerateVariation = useCallback(
    async (prop: VisualReference, version: PropVersion, customPrompt?: string) => {
      if (!projectId || !onUpdateObjectReference) {
        toast.error('Unable to update prop variation')
        return
      }
      if (!isDisplayableImageUrl(prop.imageUrl)) {
        toast.info('Generate or upload the Base prop still first so this variation matches it.')
        return
      }
      const busy = propVersionBusyKey(prop.id, version.id)
      setGeneratingKey(busy)
      try {
        const anchor = resolveAnchorForPropVersion(prop, version.id)
        const prompt =
          customPrompt?.trim() ||
          version.generationPrompt?.trim() ||
          buildPropVariationPrompt(prop, version, anchor, artStyle)
        const response = await fetch('/api/vision/generate-object', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            artStyle,
            name: `${prop.name} (${version.name})`,
            description: `${prop.description || ''} — ${version.stateNotes}`.trim(),
            prompt,
            category: prop.category || 'other',
            referenceImageUrl: anchor.anchorImageUrl || prop.imageUrl,
          }),
        })
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || 'Failed to generate prop variation')
        }
        const patched = patchPropVersion(prop, version.id, {
          imageUrl: data.imageUrl,
          generationPrompt: prompt,
          needsImageRegen: false,
        })
        const cascaded = withStaleDownstreamPropVersionsAfterVersionChange(
          patched,
          version.id
        )
        await onUpdateObjectReference(prop.id, { versions: cascaded.versions })
        toast.success(`Generated "${version.name}" for ${prop.name}`)
      } catch (error) {
        console.error('[PropLibrary] Generate variation:', error)
        toast.error(error instanceof Error ? error.message : 'Variation generation failed')
      } finally {
        setGeneratingKey(null)
      }
    },
    [artStyle, onUpdateObjectReference, projectId]
  )

  const handleUploadVariationImage = useCallback(
    async (
      prop: VisualReference,
      version: PropVersion,
      event: React.ChangeEvent<HTMLInputElement>
    ) => {
      const file = event.target.files?.[0]
      if (!file || !projectId || !onUpdateObjectReference) return
      const busy = propVersionBusyKey(prop.id, version.id)
      setUploadingKey(busy)
      try {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('projectId', projectId)
        formData.append('referenceId', `${prop.id}-${version.id}`)
        formData.append('referenceType', 'object')
        const response = await fetch('/api/reference/upload-image', {
          method: 'POST',
          body: formData,
        })
        if (!response.ok) throw new Error('Upload failed')
        const result = await response.json()
        const patched = patchPropVersion(prop, version.id, {
          imageUrl: result.imageUrl,
          needsImageRegen: false,
        })
        const cascaded = withStaleDownstreamPropVersionsAfterVersionChange(
          patched,
          version.id
        )
        await onUpdateObjectReference(prop.id, { versions: cascaded.versions })
        toast.success(`Uploaded image for "${version.name}"`)
      } catch (error) {
        console.error('[PropLibrary] Upload variation:', error)
        toast.error('Failed to upload variation image')
      } finally {
        setUploadingKey(null)
        event.target.value = ''
      }
    },
    [onUpdateObjectReference, projectId]
  )

  const handleAddDirectedVariation = useCallback(
    async (payload: {
      name: string
      stateNotes: string
      appliesFrom?: PropVersionAppliesFrom
      sceneNumbers?: number[]
    }) => {
      if (!directedProp || !onUpdateObjectReference) return
      setDirectedSubmitting(true)
      try {
        const { prop: updatedProp, version } = appendDirectedPropVersion(directedProp, payload)
        await onUpdateObjectReference(directedProp.id, {
          versions: updatedProp.versions,
        })
        setDirectedProp(null)
        setExpandedPropIds((prev) => new Set(prev).add(directedProp.id))
        setFocusedVersionId(version.id)
        toast.success(`Added variation "${version.name}"`)
      } catch (error) {
        console.error('[PropLibrary] Add variation:', error)
        toast.error('Failed to add prop variation')
      } finally {
        setDirectedSubmitting(false)
      }
    },
    [directedProp, onUpdateObjectReference]
  )

  const handleRemoveVariation = useCallback(
    async (prop: VisualReference, version: PropVersion) => {
      if (!onUpdateObjectReference) return
      const updated = removePropVersion(prop, version.id)
      await onUpdateObjectReference(prop.id, { versions: updated.versions })
      toast.success(`Removed variation "${version.name}"`)
    },
    [onUpdateObjectReference]
  )

  const handleSyncPropChangesFromScript = useCallback(
    async (prop: VisualReference) => {
      if (!onUpdateObjectReference || scenes.length === 0) {
        toast.info('No script scenes available to check.')
        return
      }
      setSyncingPropId(prop.id)
      try {
        const matchedNums = new Set(propSceneNumbersMap.get(prop.id) || [])
        const scopedScenes = scenes
          .map((raw, idx) => {
            const num = Number(
              (raw as { sceneNumber?: unknown; scene_number?: unknown }).sceneNumber ??
                (raw as { scene_number?: unknown }).scene_number ??
                idx + 1
            )
            const sceneNumber = Number.isFinite(num) && num > 0 ? num : idx + 1
            const beats = getSceneBeats(raw)
            return {
              sceneNumber,
              heading:
                typeof (raw as { heading?: unknown }).heading === 'string'
                  ? String((raw as { heading?: unknown }).heading)
                  : typeof ((raw as { heading?: { text?: unknown } }).heading?.text) === 'string'
                    ? String((raw as { heading?: { text?: unknown } }).heading?.text)
                    : undefined,
              action:
                typeof (raw as { action?: unknown }).action === 'string'
                  ? String((raw as { action?: unknown }).action)
                  : undefined,
              visualDescription:
                typeof (raw as { visualDescription?: unknown }).visualDescription === 'string'
                  ? String((raw as { visualDescription?: unknown }).visualDescription)
                  : undefined,
              beats: beats.map((b) => ({
                beatId: b.beatId,
                kind: b.kind,
                actionDescription: b.actionDescription?.trim() || undefined,
                line: b.line?.trim() || undefined,
                frozenMoment: b.beatDirection?.frozenMoment,
                propInteraction: b.beatDirection?.propInteraction,
              })),
            }
          })
          .filter((s) => matchedNums.size === 0 || matchedNums.has(s.sceneNumber))

        const response = await fetch('/api/vision/sync-prop-versions-from-script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prop: {
              id: prop.id,
              name: prop.name,
              description: prop.description,
              category: prop.category,
              dimensions: prop.dimensions,
              versions: prop.versions || [],
            },
            scenes: scopedScenes,
            screenplayContext,
          }),
        })
        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || 'Failed to check script changes')
        }
        const suggestions = Array.isArray(data.suggestions) ? data.suggestions : []
        if (suggestions.length === 0) {
          toast.info(`No lasting physical state changes detected for ${prop.name}.`)
          return
        }

        const existingNames = new Set(
          (prop.versions || []).map((v) => v.name.trim().toLowerCase())
        )
        let working = prop
        let added = 0
        for (const s of suggestions) {
          const name = String(s.name || '').trim()
          const stateNotes = String(s.stateNotes || '').trim()
          if (!name || !stateNotes) continue
          if (existingNames.has(name.toLowerCase())) continue
          existingNames.add(name.toLowerCase())
          const res = appendDirectedPropVersion(working, {
            name,
            stateNotes,
            appliesFrom: s.appliesFrom,
            sceneNumbers: s.sceneNumbers,
            reason: s.reason,
          })
          working = res.prop
          added += 1
        }
        if (added === 0) {
          toast.info(`All detected prop states for ${prop.name} are already tracked.`)
          return
        }
        await onUpdateObjectReference(prop.id, { versions: working.versions })
        toast.success(
          `Added ${added} prop variation${added === 1 ? '' : 's'} for ${prop.name}`
        )
      } catch (error) {
        console.error('[PropLibrary] Script sync:', error)
        toast.error(error instanceof Error ? error.message : 'Failed to check script changes')
      } finally {
        setSyncingPropId(null)
      }
    },
    [onUpdateObjectReference, propSceneNumbersMap, scenes, screenplayContext]
  )

  const directedPropBeats = useMemo(() => {
    if (!directedProp) return []
    const preferredScenes = propSceneNumbersMap.get(directedProp.id) || []
    return buildPropBeatOptionsFromScenes(scenes, preferredScenes)
  }, [directedProp, propSceneNumbersMap, scenes])

  const versionDirectorContext = useMemo(() => {
    if (!versionDirectorTarget) return null
    const prop = objectReferences.find((o) => o.id === versionDirectorTarget.propId)
    const version = prop?.versions?.find((v) => v.id === versionDirectorTarget.versionId)
    if (!prop || !version) return null
    const anchor = resolveAnchorForPropVersion(prop, version.id)
    return { prop, version, anchor }
  }, [objectReferences, versionDirectorTarget])

  return (
    <TooltipProvider delayDuration={300}>
      <div className="space-y-2">
        {/* Compact list controls: Hide/Show list + Expand/Collapse all */}
        {objectReferences.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] text-slate-400">
            <span className="font-medium text-slate-300">
              Props ({objectReferences.length})
            </span>
            <div className="flex items-center gap-2">
              {listVisible && (
                <button
                  type="button"
                  onClick={handleToggleExpandAll}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                >
                  {allExpanded ? (
                    <>
                      <ChevronUp className="w-3 h-3" />
                      Collapse all
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3 h-3" />
                      Expand all
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setListVisible((v) => !v)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                title={listVisible ? 'Hide prop list' : 'Show prop list'}
              >
                {listVisible ? (
                  <>
                    <EyeOff className="w-3 h-3" />
                    Hide list
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" />
                    Show list
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {listVisible && (
          <div className="space-y-2">
            {objectReferences.map((prop, propIdx) => {
              const isExpanded = expandedPropIds.has(prop.id)
              const isGeneratingBase = generatingKey === prop.id
              const isUploadingBase = uploadingKey === prop.id
              const hasImage = isDisplayableImageUrl(prop.imageUrl)
              const isDeferredImage = isDeferredImageUrl(prop.imageUrl)
              const sceneNums = propSceneNumbersMap.get(prop.id) || []
              const beatCount = objectBeatCounts?.get(normalizeObjectName(prop.name))
              const sortedVersions = sortPropVersionsChronologically(prop.versions || [])
              const stillActions = objectReferenceActions(prop)
              const cameraClass =
                stillActions.tone === 'ready'
                  ? 'text-green-400'
                  : stillActions.tone === 'attention'
                    ? 'text-amber-400'
                    : 'text-red-500'
              const cameraTitle = stillActions.primary
                ? stillActions.items
                    .map((item) => formatReferenceActionCue(item))
                    .join('\n')
                : 'Base prop and all variations ready'
              const categoryMeta =
                CATEGORY_BADGE_STYLES[prop.category || 'prop'] ||
                CATEGORY_BADGE_STYLES.prop
              const baseUploadId = `prop-upload-${prop.id}-${propIdx}`

              return (
                <DraggablePropCardShell
                  key={`${prop.id}-${propIdx}`}
                  prop={prop}
                  isFocused={focusedPropId === prop.id}
                >
                  {({ attributes, listeners }) => (
                    <>
                      {/* Header - always visible (matches LocationLibrary row) */}
                      <div className="flex items-center gap-1.5 px-2.5 py-2.5 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors">
                        <span
                          {...attributes}
                          {...listeners}
                          className="cursor-grab active:cursor-grabbing text-slate-500 hover:text-slate-300 flex-shrink-0 p-0.5"
                          title="Drag prop onto a scene or prompt"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                        <button
                          type="button"
                          onClick={() => togglePropExpanded(prop.id)}
                          className="min-w-0 flex-1 flex items-center justify-between text-left gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {/* Category badge (mirrors Location INT/EXT badge) */}
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex-shrink-0 ${categoryMeta.className}`}
                            >
                              {categoryMeta.label}
                            </span>

                            {/* Prop name */}
                            <span className="font-medium text-sm text-white truncate">
                              {prop.name}
                            </span>

                            {/* Always-include / critical indicator */}
                            {prop.alwaysInclude && (
                              <span
                                className="text-amber-400 flex-shrink-0"
                                title="Always included when mentioned"
                              >
                                <Pin className="w-3 h-3" />
                              </span>
                            )}

                            {/* Scene count pill (matches LocationLibrary) */}
                            {sceneNums.length > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-cyan-500/20 text-cyan-400 rounded flex-shrink-0">
                                {sceneNums.length} scene{sceneNums.length !== 1 ? 's' : ''}
                              </span>
                            )}

                            {/* Shot/beat count pill */}
                            {beatCount && beatCount > 0 ? (
                              <span className="text-[10px] px-1.5 py-0.5 bg-slate-700/60 text-slate-300 rounded flex-shrink-0 hidden sm:inline">
                                {beatCount} shot{beatCount === 1 ? '' : 's'}
                              </span>
                            ) : null}

                            {/* Variation count badge */}
                            {sortedVersions.length > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-purple-500/20 text-purple-300 border border-purple-500/30 rounded flex-shrink-0">
                                {sortedVersions.length} var
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {/* Stoplight readiness camera */}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="inline-flex" title={cameraTitle}>
                                  <Camera className={`w-3.5 h-3.5 ${cameraClass}`} />
                                </span>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-xs whitespace-pre-line text-left">
                                {cameraTitle}
                              </TooltipContent>
                            </Tooltip>
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4 text-gray-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-gray-400" />
                            )}
                          </div>
                        </button>

                        {/* Action cue pill (Add / Missing / Changed) */}
                        <ReferenceActionCue
                          summary={stillActions}
                          onSelect={(item) => openPropAction(prop.id, item)}
                        />
                      </div>

                      {/* Expanded panel */}
                      {isExpanded &&
                        (() => {
                          const propImagePanel = isDeferredImage ? (
                            <DeferredImageSkeleton
                              className="w-full h-full rounded-md"
                              label={`Loading ${prop.name}`}
                            />
                          ) : (
                            <div
                              className={`relative rounded-md overflow-hidden bg-gray-200 dark:bg-gray-700 group ${
                                splitLayout ? 'h-full w-full' : 'aspect-video'
                              }`}
                            >
                              {hasImage ? (
                                <img
                                  src={prop.imageUrl}
                                  alt={prop.name}
                                  className={`w-full h-full ${
                                    splitLayout
                                      ? 'absolute inset-0 object-contain'
                                      : 'object-cover'
                                  }`}
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : (
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500 pointer-events-none">
                                  <ImageIcon className="w-8 h-8 text-gray-400 mb-1" />
                                  <span className="text-xs">
                                    {isUploadingBase
                                      ? 'Uploading...'
                                      : isGeneratingBase
                                        ? 'Generating...'
                                        : 'No reference image'}
                                  </span>
                                </div>
                              )}
                              {hasImage && prop.imageUrl && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setPreviewModal({
                                      title: prop.name,
                                      subtitle: prop.description,
                                      imageUrl: prop.imageUrl!,
                                    })
                                  }}
                                  className="absolute top-2 right-2 z-20 p-1.5 rounded-md bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/70"
                                  title="View full size"
                                >
                                  <Maximize2 className="w-4 h-4" />
                                </button>
                              )}
                              <input
                                id={baseUploadId}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => void handleUploadBaseImage(prop, e)}
                              />
                              <PropStillOverlay
                                alwaysVisible={!hasImage}
                                isGenerating={isGeneratingBase}
                                isUploading={isUploadingBase}
                                showQuickGenerate={!!projectId}
                                showPromptBuilder={!!onOpenObjectPromptDialog}
                                showEdit={!!onEditPropImage && hasImage}
                                onQuickGenerate={() => void handleQuickGenerateBase(prop)}
                                onPromptBuilder={() => onOpenObjectPromptDialog?.(prop)}
                                onDirector={
                                  onOpenObjectDirector
                                    ? () => onOpenObjectDirector(prop)
                                    : undefined
                                }
                                onEdit={
                                  hasImage && prop.imageUrl && onEditPropImage
                                    ? () => onEditPropImage(prop.imageUrl!, prop.id)
                                    : undefined
                                }
                                onUpload={
                                  projectId
                                    ? () => document.getElementById(baseUploadId)?.click()
                                    : undefined
                                }
                                onDownload={
                                  hasImage && prop.imageUrl
                                    ? () => {
                                        void saveImageFile({
                                          url: prop.imageUrl!,
                                          label: `prop-${prop.name}`,
                                        })
                                          .then((saved) => {
                                            if (saved) toast.success('Prop image saved')
                                          })
                                          .catch(() =>
                                            toast.error('Failed to download prop image')
                                          )
                                      }
                                    : undefined
                                }
                              />
                            </div>
                          )

                          const propDetailsPanel = (
                            <div className="space-y-2.5">
                              {/* Scene reference badges (mirrors LocationLibrary) */}
                              {(sceneNums.length > 0 || (beatCount && beatCount > 0)) && (
                                <div className="flex flex-wrap items-center gap-1 pt-1">
                                  {sceneNums.map((n) => (
                                    <span
                                      key={n}
                                      className="text-[10px] px-1.5 py-0.5 bg-slate-700/50 text-slate-300 rounded"
                                    >
                                      Scene {n}
                                    </span>
                                  ))}
                                  {beatCount && beatCount > 0 ? (
                                    <span className="text-[10px] px-1.5 py-0.5 bg-slate-800 text-slate-400 rounded">
                                      {beatCount} shot{beatCount === 1 ? '' : 's'}
                                    </span>
                                  ) : null}
                                </div>
                              )}

                              {/* Description (editable) */}
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                                    Description
                                  </span>
                                  {editingDescriptionId !== prop.id &&
                                    onUpdateObjectReference && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          setDescriptionDraft(prop.description || '')
                                          setEditingDescriptionId(prop.id)
                                        }}
                                        className="p-1 text-gray-400 hover:text-cyan-400 transition-colors"
                                        title="Edit description"
                                      >
                                        <Edit className="w-3 h-3" />
                                      </button>
                                    )}
                                </div>
                                {editingDescriptionId === prop.id ? (
                                  <div
                                    className="space-y-1.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <textarea
                                      value={descriptionDraft}
                                      onChange={(e) => setDescriptionDraft(e.target.value)}
                                      rows={3}
                                      placeholder="Visual details, materials, wear, distinctive markings..."
                                      className="w-full px-2 py-1.5 text-xs rounded border border-cyan-600/70 bg-slate-900 text-slate-100 placeholder:text-slate-500"
                                    />
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const next = descriptionDraft.trim()
                                          void onUpdateObjectReference?.(prop.id, {
                                            description: next || undefined,
                                          })
                                          setEditingDescriptionId(null)
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-cyan-600 hover:bg-cyan-500 text-white"
                                      >
                                        <Check className="w-3 h-3" />
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingDescriptionId(null)}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-slate-700 hover:bg-slate-600 text-slate-200"
                                      >
                                        <X className="w-3 h-3" />
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-xs text-gray-400 italic">
                                    {prop.description ||
                                      'Add visual details so this prop stays consistent across shots'}
                                  </p>
                                )}
                              </div>

                              {/* Dimensions / Scale & Metadata */}
                              <div
                                className="pt-2 border-t border-slate-700/60 space-y-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="space-y-1">
                                  <label className="text-[11px] font-medium text-slate-300 block">
                                    Dimensions / Scale (Proportional Continuity)
                                  </label>
                                  <input
                                    type="text"
                                    defaultValue={prop.dimensions ?? ''}
                                    placeholder="e.g. 8-inch brass canister, handheld"
                                    onBlur={(e) => {
                                      const next = e.currentTarget.value.trim()
                                      if (next === (prop.dimensions ?? '')) return
                                      void onUpdateObjectReference?.(prop.id, {
                                        dimensions: next || undefined,
                                      })
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') e.currentTarget.blur()
                                    }}
                                    className="w-full px-2 py-1 text-xs rounded border border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500"
                                  />
                                </div>

                                {onUpdateObjectReference && (
                                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <label className="flex items-center gap-1 text-slate-400">
                                      <span>Type</span>
                                      <select
                                        value={prop.category || 'prop'}
                                        onChange={(e) =>
                                          void onUpdateObjectReference(prop.id, {
                                            category: e.target.value as ObjectCategory,
                                          })
                                        }
                                        className="px-1.5 py-0.5 text-[11px] rounded border border-slate-700 bg-slate-900 text-slate-200"
                                      >
                                        <option value="prop">Prop</option>
                                        <option value="vehicle">Vehicle</option>
                                        <option value="set-piece">Set Piece</option>
                                        <option value="costume">Costume</option>
                                        <option value="technology">Technology</option>
                                        <option value="other">Other</option>
                                      </select>
                                    </label>
                                    <label className="flex items-center gap-1 text-slate-400">
                                      <span>Priority</span>
                                      <select
                                        value={prop.importance || 'important'}
                                        onChange={(e) =>
                                          void onUpdateObjectReference(prop.id, {
                                            importance: e.target.value as ObjectImportance,
                                          })
                                        }
                                        className="px-1.5 py-0.5 text-[11px] rounded border border-slate-700 bg-slate-900 text-slate-200"
                                      >
                                        <option value="critical">Critical</option>
                                        <option value="important">Important</option>
                                        <option value="background">Background</option>
                                      </select>
                                    </label>
                                    <label className="inline-flex items-center gap-1 text-slate-300 cursor-pointer ml-auto">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(prop.alwaysInclude)}
                                        onChange={(e) =>
                                          void onUpdateObjectReference(prop.id, {
                                            alwaysInclude: e.target.checked,
                                          })
                                        }
                                        className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                                      />
                                      <span>Always include</span>
                                    </label>
                                  </div>
                                )}
                              </div>

                              {/* Inline image when in narrow sidebar */}
                              {!splitLayout && propImagePanel}

                              {/* Prop Variations Section (mirrors LocationLibrary Set Versions) */}
                              <div className="pt-2 border-t border-slate-700/60 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-[11px] font-medium text-slate-300">
                                    Prop Variations
                                  </p>
                                  <div className="flex items-center gap-1.5">
                                    {onUpdateObjectReference && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          setDirectedProp(prop)
                                        }}
                                        className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded text-cyan-300 hover:bg-cyan-500/10"
                                      >
                                        <Plus className="w-3 h-3" />
                                        Add variation
                                      </button>
                                    )}
                                    {onUpdateObjectReference && scenes.length > 0 && (
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <button
                                            type="button"
                                            disabled={syncingPropId === prop.id}
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              void handleSyncPropChangesFromScript(prop)
                                            }}
                                            className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded font-medium border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
                                          >
                                            {syncingPropId === prop.id ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <Sparkles className="w-3 h-3" />
                                            )}
                                            <span>
                                              {syncingPropId === prop.id
                                                ? 'Checking…'
                                                : 'Check script'}
                                            </span>
                                          </button>
                                        </TooltipTrigger>
                                        <TooltipContent className="max-w-xs text-xs">
                                          Scan scenes where this prop appears for lasting physical changes (e.g., cracked, burned, opened, glowing).
                                        </TooltipContent>
                                      </Tooltip>
                                    )}
                                  </div>
                                </div>

                                {sortedVersions.length === 0 ? (
                                  <p className="text-[10px] text-slate-500">
                                    No variations yet — add one if this prop visibly changes across scenes (e.g., cracked, opened, burned, glowing).
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {sortedVersions.map((version, versionIdx) => {
                                      const busyKey = propVersionBusyKey(prop.id, version.id)
                                      const versionGenerating = generatingKey === busyKey
                                      const versionUploading = uploadingKey === busyKey
                                      const versionHasImage = isDisplayableImageUrl(
                                        version.imageUrl
                                      )
                                      const versionUploadId = `prop-version-upload-${version.id}`
                                      const versionAnchor = resolveAnchorForPropVersion(
                                        prop,
                                        version.id
                                      )
                                      const versionAction = stillActions.items.find(
                                        (item) => item.id === version.id
                                      )

                                      return (
                                        <div
                                          key={version.id}
                                          id={`prop-version-${version.id}`}
                                          className={`rounded border border-slate-700 bg-slate-900/40 p-2 space-y-1.5 ${
                                            focusedVersionId === version.id
                                              ? 'ring-2 ring-amber-400/80'
                                              : ''
                                          }`}
                                        >
                                          <div className="flex items-start gap-1.5">
                                            <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700 shrink-0">
                                              Step {versionIdx + 1}
                                            </span>
                                            <p className="text-[11px] font-medium text-white truncate flex-1">
                                              {version.name}
                                            </p>
                                            <span
                                              className="text-[9px] text-slate-400 truncate max-w-[130px] shrink-0"
                                              title={`Anchored to ${versionAnchor.anchorLabel}`}
                                            >
                                              From {versionAnchor.anchorLabel}
                                            </span>
                                            {versionHasImage && version.imageUrl && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation()
                                                  setPreviewModal({
                                                    title: `${prop.name} — ${version.name}`,
                                                    subtitle: version.stateNotes,
                                                    imageUrl: version.imageUrl!,
                                                  })
                                                }}
                                                className="p-0.5 rounded text-slate-500 hover:text-white hover:bg-slate-700 flex-shrink-0"
                                                title="View full size"
                                              >
                                                <Maximize2 className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                            {onUpdateObjectReference && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation()
                                                  void handleRemoveVariation(prop, version)
                                                }}
                                                className="p-0.5 rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10 flex-shrink-0"
                                                title="Remove variation"
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>

                                          <p className="text-[10px] text-slate-400 line-clamp-2">
                                            {version.stateNotes}
                                          </p>

                                          {version.appliesFrom ? (
                                            <p className="text-[10px] text-slate-500">
                                              Applies from Scene {version.appliesFrom.sceneNumber} · Shot{' '}
                                              {version.appliesFrom.beatIndex + 1}
                                            </p>
                                          ) : version.sceneNumbers &&
                                            version.sceneNumbers.length > 0 ? (
                                            <p className="text-[10px] text-slate-500">
                                              Applies from Scene {version.sceneNumbers[0]}
                                            </p>
                                          ) : null}

                                          {versionAction && (
                                            <ReferenceActionCue
                                              summary={{
                                                tone:
                                                  versionAction.action === 'changed'
                                                    ? 'attention'
                                                    : 'action',
                                                items: [versionAction],
                                                primary: versionAction,
                                              }}
                                              onSelect={() => {
                                                void handleQuickGenerateVariation(prop, version)
                                              }}
                                            />
                                          )}

                                          <input
                                            id={versionUploadId}
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={(e) =>
                                              void handleUploadVariationImage(prop, version, e)
                                            }
                                          />

                                          {versionHasImage ? (
                                            <div className="relative rounded-md overflow-hidden bg-slate-800 group aspect-video">
                                              <img
                                                src={version.imageUrl}
                                                alt={`${prop.name} — ${version.name}`}
                                                className="w-full h-full object-cover"
                                                loading="lazy"
                                                decoding="async"
                                              />
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation()
                                                  setPreviewModal({
                                                    title: `${prop.name} — ${version.name}`,
                                                    subtitle: version.stateNotes,
                                                    imageUrl: version.imageUrl!,
                                                  })
                                                }}
                                                className="absolute top-2 right-2 z-20 p-1.5 rounded-md bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/70"
                                                title="View full size"
                                              >
                                                <Maximize2 className="w-4 h-4" />
                                              </button>
                                              <PropStillOverlay
                                                isGenerating={versionGenerating}
                                                isUploading={versionUploading}
                                                showQuickGenerate={!!projectId}
                                                showEdit={!!onEditPropImage && !!version.imageUrl}
                                                onQuickGenerate={() =>
                                                  void handleQuickGenerateVariation(prop, version)
                                                }
                                                onDirector={() =>
                                                  setVersionDirectorTarget({
                                                    propId: prop.id,
                                                    versionId: version.id,
                                                  })
                                                }
                                                onEdit={
                                                  onEditPropImage && version.imageUrl
                                                    ? () =>
                                                        onEditPropImage(
                                                          version.imageUrl!,
                                                          prop.id,
                                                          version.id
                                                        )
                                                    : undefined
                                                }
                                                onUpload={() =>
                                                  document
                                                    .getElementById(versionUploadId)
                                                    ?.click()
                                                }
                                                onDownload={() => {
                                                  void saveImageFile({
                                                    url: version.imageUrl!,
                                                    label: `prop-${prop.name}-${version.name}`,
                                                  })
                                                    .then((saved) => {
                                                      if (saved)
                                                        toast.success(
                                                          'Prop variation image saved'
                                                        )
                                                    })
                                                    .catch(() =>
                                                      toast.error(
                                                        'Failed to download prop variation image'
                                                      )
                                                    )
                                                }}
                                              />
                                            </div>
                                          ) : versionGenerating || versionUploading ? (
                                            <div className="relative rounded-md overflow-hidden bg-slate-800 aspect-video flex flex-col items-center justify-center gap-2">
                                              <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
                                              <span className="text-xs text-gray-400">
                                                {versionUploading
                                                  ? 'Uploading...'
                                                  : 'Generating...'}
                                              </span>
                                            </div>
                                          ) : (
                                            <div className="relative rounded-md overflow-hidden bg-slate-800 group aspect-video">
                                              <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500 pointer-events-none">
                                                <ImageIcon className="w-7 h-7 text-gray-400 mb-1" />
                                                <span className="text-xs">
                                                  No variation still yet
                                                </span>
                                              </div>
                                              <PropStillOverlay
                                                alwaysVisible
                                                isGenerating={versionGenerating}
                                                isUploading={versionUploading}
                                                showQuickGenerate={!!projectId}
                                                showEdit={false}
                                                onQuickGenerate={() =>
                                                  void handleQuickGenerateVariation(prop, version)
                                                }
                                                onDirector={() =>
                                                  setVersionDirectorTarget({
                                                    propId: prop.id,
                                                    versionId: version.id,
                                                  })
                                                }
                                                onUpload={() =>
                                                  document
                                                    .getElementById(versionUploadId)
                                                    ?.click()
                                                }
                                              />
                                            </div>
                                          )}
                                        </div>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>

                              {/* Remove prop button */}
                              {onRemoveProp && (
                                <div className="pt-2 border-t border-slate-700/60 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onRemoveProp(prop.id)
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Remove prop
                                  </button>
                                </div>
                              )}
                            </div>
                          )

                          return (
                            <div className="px-3 pb-3 pt-1 border-t border-gray-200 dark:border-gray-700/60">
                              {splitLayout ? (
                                <ReferenceSplitPane
                                  image={propImagePanel}
                                  controls={propDetailsPanel}
                                />
                              ) : (
                                propDetailsPanel
                              )}
                            </div>
                          )
                        })()}
                    </>
                  )}
                </DraggablePropCardShell>
              )
            })}
          </div>
        )}

        {/* Add Prop Variation dialog */}
        <DirectedPropVersionDialog
          open={!!directedProp}
          onOpenChange={(open) => {
            if (!open) setDirectedProp(null)
          }}
          propName={directedProp?.name || 'Prop'}
          beats={directedPropBeats}
          isSubmitting={directedSubmitting}
          onConfirm={handleAddDirectedVariation}
        />

        {/* Variation Still Director dialog */}
        {versionDirectorContext && (
          <ReferenceStillDirectorDialog
            open
            onOpenChange={(next) => {
              if (!next) setVersionDirectorTarget(null)
            }}
            projectId={projectId}
            kind="object"
            label={`${versionDirectorContext.prop.name} — ${versionDirectorContext.version.name}`}
            currentPrompt={
              versionDirectorContext.version.generationPrompt?.trim() ||
              buildPropVariationPrompt(
                versionDirectorContext.prop,
                versionDirectorContext.version,
                versionDirectorContext.anchor,
                artStyle
              )
            }
            context={{
              name: `${versionDirectorContext.prop.name} (${versionDirectorContext.version.name})`,
              description: `${versionDirectorContext.prop.description || ''} — ${versionDirectorContext.version.stateNotes}`.trim(),
              category: versionDirectorContext.prop.category,
            }}
            onSave={async ({ prompt, generate }) => {
              const { prop, version } = versionDirectorContext
              if (onUpdateObjectReference) {
                const updated = patchPropVersion(prop, version.id, {
                  generationPrompt: prompt,
                })
                await onUpdateObjectReference(prop.id, { versions: updated.versions })
              }
              if (generate) {
                await handleQuickGenerateVariation(prop, version, prompt)
              }
            }}
          />
        )}

        {/* Full-size Image Preview Modal */}
        <Dialog
          open={!!previewModal}
          onOpenChange={(open) => {
            if (!open) setPreviewModal(null)
          }}
        >
          <DialogContent className="max-w-3xl bg-gray-900 border-gray-700 text-gray-100">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Package className="w-4 h-4 text-cyan-400" />
                {previewModal?.title}
              </DialogTitle>
              {previewModal?.subtitle && (
                <DialogDescription className="text-gray-400">
                  {previewModal.subtitle}
                </DialogDescription>
              )}
            </DialogHeader>
            {previewModal?.imageUrl && (
              <div className="relative rounded-lg overflow-hidden bg-black/50 flex items-center justify-center max-h-[70vh]">
                <img
                  src={previewModal.imageUrl}
                  alt={previewModal.title}
                  className="max-h-[70vh] w-auto object-contain"
                />
              </div>
            )}
            <DialogFooter>
              {previewModal?.imageUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void saveImageFile({
                      url: previewModal.imageUrl,
                      label: `prop-${previewModal.title}`,
                    })
                      .then((saved) => {
                        if (saved) toast.success('Prop image saved')
                      })
                      .catch(() => toast.error('Failed to download prop image'))
                  }}
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  Download
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => setPreviewModal(null)}
              >
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  )
}

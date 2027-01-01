'use client'

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { DndContext } from '@dnd-kit/core'
import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { Plus, Trash2, ChevronDown, ChevronUp, Images, Package, Users, Info, Maximize2, Sparkles, Film, Wand2, Loader2, Upload, Copy, CheckCircle2, AlertCircle, LayoutGrid, MapPin, Zap, Settings2, Download, Share2, Clapperboard, RotateCcw } from 'lucide-react'
import { ReferenceTransferDialog } from '@/components/series/ReferenceTransferDialog'
import type { ReferenceTransferDirection } from '@/types/series'
import { toast } from 'sonner'
import { saveImageFile } from '@/lib/download/saveFile'
import { ProductTabList, ProductEmptyState } from '@/components/product'
import { Button } from '@/components/ui/Button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/textarea'
import { CharacterLibrary, CharacterLibraryProps } from './CharacterLibrary'
import { VerifiedAvatarHandlesBar } from './VerifiedAvatarHandlesBar'
import { SceneImageFrame } from './SceneImageFrame'
import { VisualReference, VisualReferenceType, ObjectCategory, LocationReference, LocationVersion } from '@/types/visionReferences'
import { BackdropGeneratorModal, SceneForBackdrop, CharacterForBackdrop } from './BackdropGeneratorModal'
import { BackdropMode } from '@/lib/vision/backdropGenerator'
import { ObjectSuggestionPanel, type AutoAddedObject } from './ObjectSuggestionPanel'
import {
  countObjectBeatReferences,
  normalizeObjectName,
  slimSceneForObjectUsage,
} from '@/lib/vision/objectBeatUsage'
import { LocationLibrary } from './LocationLibrary'
import { PropLibrary } from './PropLibrary'
import { ReferenceLibraryLookupBar } from './ReferenceLibraryLookupBar'
import {
  filterLocationReferences,
  filterObjectReferences,
  libraryFilterEmptyMessage,
  type LibrarySceneFilter,
} from '@/lib/vision/referenceLibraryLookup'
import { LocationPromptPayload } from './LocationPromptBuilder'
import { ImageEditModal } from './ImageEditModal'
import { ReferenceStillDirectorDialog } from './ReferenceStillDirectorDialog'
import { ShareContinuityDialog } from './ShareContinuityDialog'
import { seedObjectDirectorPrompt } from '@/lib/intelligence/reference-still-director-fallback'
import type { ReferenceExpressScope } from '@/lib/vision/referenceExpress/types'
import { LibraryAgentConfirmDialog } from './LibraryAgentConfirmDialog'
import { SceneReferenceCard } from './SceneReferenceCard'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { DetailedSceneDirection } from '@/types/scene-direction'
import { buildObjectReferencePrompt } from '@/lib/vision/referenceExpressPrompts'
import { resolveReferenceReadiness } from '@/lib/vision/referenceReadiness'
import {
  firstLibraryTabWithRequiredWork,
  libraryTabForPrimaryAction,
  pendingKindAgentRunForAction,
  objectReferenceActions,
  summarizeLibraryRequiredActions,
} from '@/lib/vision/libraryKindAgents'
import { ReferenceActionCue } from './ReferenceActionCue'
import type { ReferenceExpressKind } from '@/lib/vision/referenceExpress/types'
import { ReferenceLibraryNextActionBanner } from './ReferenceLibraryNextActionBanner'
import {
  DeferredImageSkeleton,
  isDeferredImageUrl,
  isDisplayableImageUrl,
} from '@/components/vision/DeferredImageSkeleton'
import { ReferenceSplitPane } from './ReferenceSplitPane'
import { ReferenceLibraryScopePanel } from './ReferenceLibraryScopePanel'
import {
  libraryAssetToCharacter,
  libraryAssetToLocation,
  libraryAssetToProp,
} from '@/lib/referenceLibrary/visionProjection'
import type { ReferenceAssetRecord } from '@/types/referenceLibrary'
import { patchLocationVersion } from '@/lib/vision/locationVersionResolve'
import {
  patchPropVersion,
  withStaleDownstreamPropVersionsAfterVersionChange,
  withStalePropVersionsAfterBaseChange,
} from '@/lib/vision/propVersionResolve'

// Extended scene type for Scene tab that includes sceneDirection
interface SceneWithDirection {
  id?: string
  sceneId?: string
  heading?: string | { text?: string }
  visualDescription?: string
  action?: string
  summary?: string
  sceneDirection?: DetailedSceneDirection
  sceneReferenceImageUrl?: string
  imageUrl?: string
}

export interface VisionReferencesSidebarProps extends Omit<
  CharacterLibraryProps,
  'compact' | 'pendingKindAgentRun' | 'onPendingKindAgentRunConsumed'
> {
  /** Project ID for uploads */
  projectId?: string
  /** Global Art Style resolved from project / series */
  artStyle?: string
  /** Series context — enables import/share with series reference library */
  seriesId?: string | null
  seriesTitle?: string
  seriesBibleVersion?: string
  projectBibleVersion?: string
  onReferenceLibrarySynced?: () => void
  sceneReferences: VisualReference[]
  objectReferences: VisualReference[]
  onCreateReference: (type: VisualReferenceType, payload: { name: string; description?: string; file?: File | null }) => Promise<void> | void
  onRemoveReference: (type: VisualReferenceType, referenceId: string) => void
  /** Scenes for backdrop generation (with sceneDirection) */
  scenes?: SceneForBackdrop[]
  /** Characters for Silent Portrait mode */
  backdropCharacters?: CharacterForBackdrop[]
  /** Callback when a backdrop is generated */
  onBackdropGenerated?: (reference: { name: string; description?: string; imageUrl: string; sourceSceneNumber?: number; backdropMode: BackdropMode }) => void | Promise<void>
  /** Callback to insert a backdrop segment at the beginning of a scene */
  onInsertBackdropSegment?: (sceneId: string, referenceId: string, imageUrl: string, name: string) => void
  /** Callback when an object is generated (for ObjectSuggestionPanel) */
  onObjectGenerated?: (object: {
    name: string
    description: string
    imageUrl: string
    category: ObjectCategory
    importance: 'critical' | 'important' | 'background'
    generationPrompt: string
    aiGenerated: boolean
  }) => void | Promise<void>
  /** Callback when objects recurring across beats are added to the library un-imaged */
  onObjectsAutoAdded?: (objects: AutoAddedObject[]) => void | Promise<void>
  /** Confirm-to-merge synonym object rows already in the library */
  onMergeObjects?: (primaryId: string, duplicateIds: string[]) => void | Promise<void>
  /** Drop library rows from a duplicate cluster */
  onDeleteDuplicateObjects?: (ids: string[], keeperId?: string) => void | Promise<void>
  /** Remove every object still from this project library */
  onDeleteAllObjectReferences?: () => void | Promise<void>
  /** Persist not-a-duplicate pair keys */
  onIgnoreObjectDuplicates?: (pairs: string[]) => void | Promise<void>
  objectDuplicateIgnores?: string[]
  /** Callback to update a reference image after editing */
  onUpdateReferenceImage?: (type: 'scene' | 'object', referenceId: string, newImageUrl: string) => void | Promise<void>
  /** Persist a directed object generation prompt without generating. */
  onSaveObjectPrompt?: (referenceId: string, prompt: string) => void | Promise<void>
  /** Update object metadata (description, dimensions, name, etc.) */
  onUpdateObjectReference?: (
    referenceId: string,
    patch: Partial<VisualReference>
  ) => void | Promise<void>
  /** Callback to edit a character's reference image */
  onEditCharacterImage?: (characterId: string, imageUrl: string) => void | Promise<void>
  /** Show production readiness progress section */
  showProductionReadiness?: boolean
  /** All scenes data for readiness calculation (now with full sceneDirection) */
  allScenes?: SceneWithDirection[]
  /** Callback to generate a scene reference image */
  onGenerateSceneReferenceImage?: (sceneIdx: number) => void
  /** Callback to upload a scene reference image */
  onUploadSceneReferenceImage?: (sceneIdx: number, file: File) => void
  /** Callback to edit a scene reference image */
  onEditSceneReferenceImage?: (sceneIdx: number, imageUrl: string) => void
  /** Callback to add scene reference image to library */
  onAddSceneReferenceToLibrary?: (sceneIdx: number, imageUrl: string, name: string) => void
  /** Index of scene currently generating reference image */
  generatingReferenceForScene?: number | null
  // Legacy props (deprecated - keep for backward compatibility)
  /** @deprecated Use onGenerateSceneReferenceImage */
  onGenerateSceneImage?: (sceneIdx: number) => void
  /** @deprecated Use onUploadSceneReferenceImage */
  onUploadSceneImage?: (sceneIdx: number, file: File) => void
  /** @deprecated Use onEditSceneReferenceImage */
  onEditSceneImage?: (sceneIdx: number, imageUrl: string) => void
  /** @deprecated Use onAddSceneReferenceToLibrary */
  onAddToReferenceLibrary?: (imageUrl: string, name: string, sceneNumber: number) => void
  /** @deprecated Use generatingReferenceForScene */
  generatingImageForScene?: number | null
  onGenerateAllSceneImages?: () => void
  isGeneratingAllSceneImages?: boolean
  /** Location references for environment consistency */
  locationReferences?: LocationReference[]
  /** Callback to update all location references */
  onUpdateLocationReferences?: (locations: LocationReference[]) => void | Promise<void>
  /** Callback to remove a location reference */
  onRemoveLocationReference?: (locationId: string) => void | Promise<void>
  /** Callback to generate a location reference image */
  onGenerateLocationImage?: (location: LocationReference) => void | Promise<void>
  /** Callback to generate a location image with prompt builder payload */
  onGenerateLocationImageWithPrompt?: (payload: LocationPromptPayload) => void | Promise<void>
  /** Callback to upload a location reference image */
  onUploadLocationImage?: (locationId: string, file: File) => void | Promise<void>
  onGenerateLocationVersion?: (location: LocationReference, version: LocationVersion) => void | Promise<void>
  onUploadLocationVersionImage?: (locationId: string, versionId: string, file: File) => void | Promise<void>
  /** ID of location currently generating an image */
  generatingLocationId?: string | null
  /** Optional callback to generate scene direction + shot optimization for a 0-based scene index */
  onGenerateSceneDirection?: (sceneIdx: number, generatedDirection?: any) => Promise<void> | void
  /**
   * Batch-generate missing reference images. Library Agent omits `kinds`;
   * Cast / Location / Object Agents pass a single kind. Kind agents can wait
   * until the batch lands so nested looks can be drawn from the new bases.
   */
  onExpressGenerateReferences?: (
    scope?: ReferenceExpressScope,
    options?: { waitUntilDone?: boolean }
  ) => Promise<unknown>
  isExpressGeneratingReferences?: boolean
  /** Atomically wipe stale continuity items and rebuild Cast, Wardrobes, Locations, and Props from script */
  onResetContinuityFromScript?: (options: {
    preservePortraitsAndVoices: boolean
  }) => Promise<void>
  isResettingContinuity?: boolean
  getLatestCharacters?: () => any[]
  getLatestLocations?: () => LocationReference[]
  /** When true, hide the in-panel "Reference Library" heading (dialog provides its own) */
  hideTitle?: boolean
  /** Layout context for scroll/padding tweaks */
  layout?: 'sidebar' | 'dialog'
  /** Open directly to a reference sub-tab */
  initialTab?: 'cast' | 'object' | 'locations'
  /** Deep-link directly to a specific Cast, Wardrobe, Location, Version, or Prop item */
  deepLink?: {
    tab: 'cast' | 'object' | 'locations'
    characterId?: string
    wardrobeId?: string
    locationId?: string
    versionId?: string
    objectId?: string
    nonce?: number
  } | null
}

interface ReferenceSectionProps {
  title: string
  type: VisualReferenceType
  references: VisualReference[]
  icon: React.ReactNode
  onAdd: (type: VisualReferenceType) => void
  onRemove: (type: VisualReferenceType, id: string) => void
  /** Show "Generate" button for scenes */
  showGenerateButton?: boolean
  onGenerate?: () => void
  /** Scenes for Add to Timeline feature (scene backdrops only) */
  scenes?: SceneForBackdrop[]
  /** Callback to insert a backdrop segment */
  onInsertBackdropSegment?: (sceneId: string, referenceId: string, imageUrl: string, name: string) => void
}

interface DraggableReferenceCardProps {
  reference: VisualReference
  /** Beats in the script that handle this object, when known */
  beatCount?: number
  onRemove?: () => void
  /** Scenes for Add to Timeline feature (scene backdrops only) */
  scenes?: SceneForBackdrop[]
  /** Callback to insert a backdrop segment */
  onInsertBackdropSegment?: (sceneId: string, referenceId: string, imageUrl: string, name: string) => void
  /** Callback to edit the reference image */
  onEditImage?: (imageUrl: string, referenceId: string, type: 'scene' | 'object') => void
  /** Reference type for edit context */
  referenceType?: 'scene' | 'object'
  /** Project ID for uploads */
  projectId?: string
  /** Global Art Style for object reference generation */
  artStyle?: string
  /** Callback when an image is uploaded */
  onImageUploaded?: (referenceId: string, referenceType: 'scene' | 'object', imageUrl: string) => void | Promise<void>
  /** Open prompt dialog for object reference regeneration (Objects tab) */
  onOpenObjectPromptDialog?: (reference: VisualReference) => void
  onOpenObjectDirector?: (reference: VisualReference) => void
  onUpdateObjectReference?: (
    referenceId: string,
    patch: Partial<VisualReference>
  ) => void | Promise<void>
  isFocused?: boolean
  /** 50/50 image | controls layout for Reference Library dialog */
  splitLayout?: boolean
}

function DraggableReferenceCard({
  reference,
  beatCount,
  onRemove,
  scenes,
  onInsertBackdropSegment,
  onEditImage,
  referenceType,
  projectId,
  artStyle,
  onImageUploaded,
  onOpenObjectPromptDialog,
  onOpenObjectDirector,
  onUpdateObjectReference,
  isFocused = false,
  splitLayout = false,
}: DraggableReferenceCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `visual-reference-${reference.id}`,
    data: {
      referenceType: reference.type,
      referenceId: reference.id,
      name: reference.name,
      description: reference.description,
      imageUrl: reference.imageUrl,
    },
  })

  const [isExpanded, setIsExpanded] = useState(false)
  const [showSceneSelector, setShowSceneSelector] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [isQuickGenerating, setIsQuickGenerating] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const isObjectCard = referenceType === 'object' && !!projectId
  const hasImage = !!reference.imageUrl

  // Handle file upload for reference image
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || !projectId || !referenceType) return

    setIsUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('projectId', projectId)
      formData.append('referenceId', reference.id)
      formData.append('referenceType', referenceType)

      const response = await fetch('/api/reference/upload-image', {
        method: 'POST',
        body: formData
      })

      if (!response.ok) {
        throw new Error('Upload failed')
      }

      const result = await response.json()
      // Notify parent component of the update
      if (onImageUploaded) {
        await onImageUploaded(reference.id, referenceType, result.imageUrl)
      }
      toast.success(`${referenceType === 'scene' ? 'Scene' : 'Prop'} image uploaded`)
    } catch (error) {
      console.error('Upload error:', error)
      toast.error('Failed to upload image')
    } finally {
      setIsUploading(false)
      // Reset input
      event.target.value = ''
    }
  }

  const handleQuickGenerateObject = async () => {
    if (!isObjectCard || !onImageUploaded) return
    setIsQuickGenerating(true)
    try {
      const response = await fetch('/api/vision/generate-object', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          artStyle,
          name: reference.name,
          description: reference.description || '',
          prompt: buildObjectReferencePrompt(reference, artStyle),
          category: reference.category || 'other',
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate image')
      }
      await onImageUploaded(reference.id, 'object', data.imageUrl)
      toast.success('Prop reference image updated')
    } catch (error) {
      console.error('[DraggableReferenceCard] Quick generate:', error)
      toast.error(error instanceof Error ? error.message : 'Generation failed')
    } finally {
      setIsQuickGenerating(false)
    }
  }

  // Helper to get scene label
  const getSceneLabel = (scene: SceneForBackdrop): string => {
    const num = scene.scene_number ?? 0
    const headingText = typeof scene.heading === 'string' ? scene.heading : scene.heading?.text
    return headingText ? `Scene ${num}: ${headingText}` : `Scene ${num}`
  }

  // Check if we can show the Add to Timeline button
  const canAddToTimeline = scenes && scenes.length > 0 && onInsertBackdropSegment && reference.imageUrl

  const imagePanel = (
    <div className={`relative rounded-md overflow-hidden bg-gray-100 dark:bg-gray-800 group ${splitLayout ? 'h-full w-full' : 'w-full aspect-video mb-2'}`}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileUpload}
      />

      {isDeferredImageUrl(reference.imageUrl) ? (
        <DeferredImageSkeleton className="w-full h-full" label={`Loading ${reference.name}`} />
      ) : isDisplayableImageUrl(reference.imageUrl) ? (
        <img
          src={reference.imageUrl}
          alt={reference.name}
          className={`w-full h-full ${splitLayout ? 'object-contain' : 'object-cover'}`}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500">
          <Images className="w-8 h-8 text-gray-400" />
          {!isObjectCard && <span className="text-xs mt-1">No image</span>}
        </div>
      )}

      {reference.imageUrl && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation()
            e.preventDefault()
          }}
          onClick={(e) => {
            e.stopPropagation()
            setIsExpanded(true)
          }}
          className="absolute top-2 right-2 z-20 p-1.5 rounded-md bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/70"
          title="View full size"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      )}

      {isObjectCard ? (
        <div
          className={`absolute inset-0 z-10 bg-black/40 transition-opacity flex items-center justify-center gap-3 ${
            hasImage ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'
          }`}
        >
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      e.preventDefault()
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleQuickGenerateObject()
                    }}
                    disabled={isQuickGenerating || isUploading}
                    className="p-3 bg-indigo-600/80 hover:bg-indigo-600 rounded-full transition-colors disabled:opacity-50"
                  >
                    {isQuickGenerating ? (
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    ) : (
                      <Zap className="w-5 h-5 text-white" />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent>{hasImage ? 'Quick Regenerate Image' : 'Quick Generate Image'}</TooltipContent>
              </Tooltip>

              {onOpenObjectPromptDialog && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        e.preventDefault()
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenObjectPromptDialog(reference)
                      }}
                      disabled={isQuickGenerating || isUploading}
                      className="p-3 bg-amber-600/80 hover:bg-amber-600 rounded-full transition-colors disabled:opacity-50"
                    >
                      <Wand2 className="w-5 h-5 text-white" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Open Prompt Builder</TooltipContent>
                </Tooltip>
              )}

              {onOpenObjectDirector && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        e.preventDefault()
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenObjectDirector(reference)
                      }}
                      disabled={isQuickGenerating || isUploading}
                      className="p-3 bg-teal-600/90 hover:bg-teal-500 rounded-full transition-colors disabled:opacity-50"
                    >
                      <Clapperboard className="w-5 h-5 text-white" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Director</TooltipContent>
                </Tooltip>
              )}

              {hasImage && onEditImage && referenceType && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        e.preventDefault()
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        onEditImage(reference.imageUrl!, reference.id, referenceType)
                      }}
                      disabled={isQuickGenerating || isUploading}
                      className="p-3 bg-purple-600/80 hover:bg-purple-600 rounded-full transition-colors disabled:opacity-50"
                    >
                      <Settings2 className="w-5 h-5 text-white" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Edit Image</TooltipContent>
                </Tooltip>
              )}

              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      e.preventDefault()
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      fileInputRef.current?.click()
                    }}
                    disabled={isUploading || isQuickGenerating}
                    className="p-3 bg-emerald-600/80 hover:bg-emerald-600 rounded-full transition-colors disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    ) : (
                      <Upload className="w-5 h-5 text-white" />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent>Upload Image</TooltipContent>
              </Tooltip>

              {hasImage && reference.imageUrl && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        e.preventDefault()
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        void saveImageFile({
                          url: reference.imageUrl!,
                          label: `object-${reference.name}`,
                        })
                          .then((saved) => {
                            if (saved) toast.success('Reference image saved')
                          })
                          .catch(() => toast.error('Failed to download reference image'))
                      }}
                      className="p-3 bg-sky-600/80 hover:bg-sky-600 rounded-full transition-colors"
                      title="Download Image"
                    >
                      <Download className="w-5 h-5 text-white" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Download Image</TooltipContent>
                </Tooltip>
              )}
            </div>
          ) : (
            <>
              {reference.imageUrl && (
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    e.preventDefault()
                    setIsExpanded(true)
                  }}
                  className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  title="View full size"
                >
                  <Maximize2 className="w-5 h-5 text-white" />
                </div>
              )}
            </>
          )}
    </div>
  )

  const detailsPanel = (
    <>
        {/* Row 2: Name and Description */}
        <div className={splitLayout ? '' : 'mb-2'}>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 line-clamp-2">{reference.name}</div>
            {isObjectCard && !hasImage ? (
              <ReferenceActionCue
                summary={objectReferenceActions(reference)}
                onSelect={() => {
                  void handleQuickGenerateObject()
                }}
              />
            ) : null}
          </div>
          {reference.description ? (
            <div className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mt-0.5">{reference.description}</div>
          ) : null}
          {isObjectCard ? (
            <div
              className="mt-2 pt-1.5 border-t border-slate-800/70 space-y-1"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <label className="text-[10px] font-medium text-slate-400 block">
                Dimensions / Scale (Proportional Continuity)
              </label>
              <input
                type="text"
                defaultValue={reference.dimensions ?? ''}
                placeholder="e.g. 8-inch brass canister, handheld"
                onBlur={(e) => {
                  const next = e.currentTarget.value.trim()
                  if (next === (reference.dimensions ?? '')) return
                  void onUpdateObjectReference?.(reference.id, {
                    dimensions: next || undefined,
                  })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
                className="w-full px-2 py-1 text-xs rounded border border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500"
              />
            </div>
          ) : null}
          {isObjectCard && beatCount && beatCount > 0 ? (
            <div className="mt-1 flex items-center gap-1.5 text-[10px]">
              <span className="px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-400">
                {beatCount} shot{beatCount === 1 ? '' : 's'}
              </span>
            </div>
          ) : null}
        </div>

        {/* Row 3: legacy actions (non–Objects cards) + Remove */}
        {!isObjectCard && (
          <div className="flex items-center gap-2 flex-wrap">
            {projectId && referenceType && (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  fileInputRef.current?.click()
                }}
                disabled={isUploading}
                className="p-1.5 rounded-md text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors disabled:opacity-50"
                title="Upload image"
              >
                {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              </button>
            )}
            <button
              onPointerDown={(e) => {
                e.stopPropagation()
                e.preventDefault()
                const prompt = reference.generationPrompt || reference.description || reference.name
                navigator.clipboard.writeText(prompt)
                toast.success('Prompt copied to clipboard')
              }}
              className="p-1.5 rounded-md text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
              title="Copy prompt"
            >
              <Copy className="w-4 h-4" />
            </button>
            {canAddToTimeline && (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  setShowSceneSelector(true)
                }}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-sf-primary/10 hover:bg-sf-primary/20 text-sf-primary text-xs font-medium transition-colors"
                title="Add to Timeline"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Add to Timeline</span>
              </button>
            )}
            {onEditImage && reference.imageUrl && referenceType && (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  onEditImage(reference.imageUrl!, reference.id, referenceType)
                }}
                className="p-1.5 rounded-md text-sf-primary hover:text-sf-primary/80 hover:bg-sf-primary/10 transition-colors"
                title="Edit image"
              >
                <Wand2 className="w-4 h-4" />
              </button>
            )}
            {hasImage && reference.imageUrl && (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  void saveImageFile({
                    url: reference.imageUrl!,
                    label: `reference-${reference.name}`,
                  })
                    .then((saved) => {
                      if (saved) toast.success('Reference image saved')
                    })
                    .catch(() => toast.error('Failed to download reference image'))
                }}
                className="p-1.5 rounded-md text-sky-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/20 transition-colors"
                title="Download image"
              >
                <Download className="w-4 h-4" />
              </button>
            )}
            {onRemove && (
              <button
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  onRemove()
                }}
                className="p-1.5 rounded-md text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                title="Remove reference"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {isObjectCard && onRemove && (
          <div className="flex justify-end pt-0.5">
            <button
              onPointerDown={(e) => {
                e.stopPropagation()
                e.preventDefault()
                onRemove()
              }}
              className="flex items-center gap-1 px-2 py-1 text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded transition-colors"
              title="Remove reference"
            >
              <Trash2 className="w-3 h-3" />
              Remove
            </button>
          </div>
        )}
    </>
  )

  return (
    <>
      <div
        id={`object-reference-${reference.id}`}
        ref={setNodeRef}
        style={{
          transform: transform ? CSS.Translate.toString(transform) : undefined,
          opacity: isDragging ? 0.65 : 1,
          cursor: 'grab',
        }}
        {...listeners}
        {...attributes}
        className={`flex flex-col p-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-sm group w-full ${
          isFocused ? 'ring-2 ring-amber-400/80' : ''
        }`}
      >
        {splitLayout ? (
          <ReferenceSplitPane image={imagePanel} controls={detailsPanel} />
        ) : (
          <>
            {imagePanel}
            {detailsPanel}
          </>
        )}
      </div>

      {/* Expanded View Dialog */}
      {isDisplayableImageUrl(reference.imageUrl) && (
        <Dialog open={isExpanded} onOpenChange={setIsExpanded}>
          <DialogContent className={`${splitLayout ? 'max-w-[50vw]' : 'max-w-[90vw]'} max-h-[90vh] p-0 bg-black border-none`}>
            <DialogHeader className="absolute top-0 left-0 right-0 p-4 pr-14 bg-gradient-to-b from-black/70 to-transparent z-10">
              <div className="flex items-center justify-between gap-2">
                <DialogTitle className="text-white">{reference.name}</DialogTitle>
                {reference.imageUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void saveImageFile({
                        url: reference.imageUrl!,
                        label: `reference-${reference.name}`,
                      })
                        .then((saved) => {
                          if (saved) toast.success('Reference image saved')
                        })
                        .catch(() => toast.error('Failed to download reference image'))
                    }}
                    className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
                    title="Download image"
                    aria-label="Download image"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                )}
              </div>
              {reference.description && (
                <DialogDescription className="text-gray-300">
                  {reference.description}
                </DialogDescription>
              )}
            </DialogHeader>
            <div className="flex items-center justify-center w-full h-full p-4">
              <img
                src={reference.imageUrl}
                alt={reference.name}
                className="max-w-full max-h-[85vh] object-contain rounded-lg"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Scene Selector Dialog for Add to Timeline */}
      {canAddToTimeline && (
        <Dialog open={showSceneSelector} onOpenChange={setShowSceneSelector}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Add to Timeline</DialogTitle>
              <DialogDescription>
                Select a scene to add "{reference.name}" as a new segment at the beginning.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[300px] overflow-y-auto space-y-2 py-2">
              {scenes?.map((scene) => {
                const sceneId = scene.id || `scene-${scene.scene_number}`
                return (
                  <button
                    key={sceneId}
                    onClick={() => {
                      onInsertBackdropSegment!(sceneId, reference.id, reference.imageUrl!, reference.name)
                      setShowSceneSelector(false)
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors border border-transparent hover:border-gray-200 dark:hover:border-gray-700"
                  >
                    <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                      {getSceneLabel(scene)}
                    </span>
                  </button>
                )
              })}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowSceneSelector(false)}>
                Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function ReferenceSection({ title, type, references, icon, onAdd, onRemove, showGenerateButton, onGenerate, scenes, onInsertBackdropBeat }: ReferenceSectionProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-900 dark:text-gray-100"
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <span className="flex-shrink-0">{icon}</span>
          <span className="truncate">{title}</span>
        </span>
        <div className="flex items-center gap-2 flex-shrink-0">
          {showGenerateButton && onGenerate && (
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation()
                onGenerate()
              }}
              className="text-sf-primary border-sf-primary/30 hover:bg-sf-primary/10"
            >
              <Sparkles className="w-4 h-4 mr-1" />
              Generate Backdrop
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation()
              onAdd(type)
            }}
          >
            <Plus className="w-4 h-4 mr-1" />
            Add
          </Button>
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>
      {open ? (
        <div className="px-4 pb-4 space-y-3">
          {references.length === 0 ? (
            <div className="text-sm text-gray-500 dark:text-gray-400 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg py-6 text-center">
              No references yet. Click "Add Reference" to upload imagery for this section.
            </div>
          ) : (
            references.map((reference) => (
              <DraggableReferenceCard 
                key={reference.id}
                reference={reference} 
                onRemove={() => onRemove(type, reference.id)}
                scenes={scenes}
                onInsertBackdropSegment={onInsertBackdropSegment}
              />
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

interface AddReferenceDialogProps {
  open: boolean
  onClose: () => void
  onSubmit: (payload: { name: string; description?: string; file?: File | null }) => Promise<void> | void
  onGenerateObject?: (payload: { name: string; description: string; prompt: string; referenceFile?: File | null }) => Promise<{ imageUrl: string } | null>
  type: VisualReferenceType | null
  isSubmitting: boolean
}

function AddReferenceDialog({ open, onClose, onSubmit, onGenerateObject, type, isSubmitting }: AddReferenceDialogProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [filePreview, setFilePreview] = useState<string | null>(null)
  const [referenceFile, setReferenceFile] = useState<File | null>(null)
  const [referencePreview, setReferencePreview] = useState<string | null>(null)
  const [mode, setMode] = useState<'upload' | 'generate'>('upload')
  const [generatedPrompt, setGeneratedPrompt] = useState('')
  const [isGeneratingPrompt, setIsGeneratingPrompt] = useState(false)
  const [isGeneratingImage, setIsGeneratingImage] = useState(false)
  const isScene = type === 'scene'
  const isObject = type === 'object'

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0]
    if (selected) {
      setFile(selected)
      setFilePreview(URL.createObjectURL(selected))
    }
  }

  const handleReferenceFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0]
    if (selected) {
      setReferenceFile(selected)
      setReferencePreview(URL.createObjectURL(selected))
    }
  }

  // Auto-generate prompt from name and description
  const generatePromptFromDescription = async () => {
    if (!name.trim()) return
    
    setIsGeneratingPrompt(true)
    try {
      // Build a default prompt based on the name and description
      const basePrompt = description.trim() || name.trim()
      const prompt = buildObjectReferencePrompt({
        id: 'draft',
        type: 'object',
        name: name.trim(),
        description: basePrompt,
      })
      
      setGeneratedPrompt(prompt)
    } finally {
      setIsGeneratingPrompt(false)
    }
  }

  const handleSubmit = async () => {
    if (!name.trim()) {
      return
    }
    await onSubmit({
      name: name.trim(),
      description: description.trim() || undefined,
      file,
    })
    resetForm()
  }

  const handleGenerateAndSubmit = async () => {
    if (!name.trim() || !generatedPrompt.trim() || !onGenerateObject) return
    
    setIsGeneratingImage(true)
    try {
      const result = await onGenerateObject({
        name: name.trim(),
        description: description.trim(),
        prompt: generatedPrompt.trim(),
        referenceFile: referenceFile || undefined
      })
      
      if (result) {
        resetForm()
        onClose()
      }
    } finally {
      setIsGeneratingImage(false)
    }
  }

  const resetForm = () => {
    setName('')
    setDescription('')
    setFile(null)
    setFilePreview(null)
    setReferenceFile(null)
    setReferencePreview(null)
    setMode('upload')
    setGeneratedPrompt('')
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !isSubmitting && !isGeneratingImage && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add {isScene ? 'Scene' : 'Prop'} Reference</DialogTitle>
          <DialogDescription>
            {isObject 
              ? 'Upload or generate a reference image to maintain visual consistency.'
              : 'Upload a reference image and details to keep visual continuity intact when generating segment prompts.'
            }
          </DialogDescription>
        </DialogHeader>

        {/* Mode Toggle for Objects */}
        {isObject && onGenerateObject && (
          <div className="flex items-center gap-2 p-1 bg-slate-800 rounded-lg">
            <button
              onClick={() => setMode('upload')}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                mode === 'upload' 
                  ? 'bg-slate-700 text-white' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Upload className="w-4 h-4" />
              Upload Image
            </button>
            <button
              onClick={() => setMode('generate')}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                mode === 'generate' 
                  ? 'bg-sf-primary/20 text-sf-primary' 
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Wand2 className="w-4 h-4" />
              Generate Image
            </button>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Reference Name</label>
            <Input 
              value={name} 
              onChange={(event) => setName(event.target.value)} 
              placeholder={isObject ? "e.g. Marcus's Pocket Watch" : "e.g. Observation Deck Lighting"} 
            />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Description</label>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={isObject 
                ? "Detailed description for image generation (materials, colors, era, condition)..."
                : "Brief notes about lighting, mood, or prop details."
              }
              onBlur={() => {
                if (mode === 'generate' && name.trim() && !generatedPrompt) {
                  generatePromptFromDescription()
                }
              }}
            />
          </div>

          {/* Upload Mode */}
          {mode === 'upload' && (
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Reference Image</label>
              <Input type="file" accept="image/*" onChange={handleFileChange} />
              {filePreview ? (
                <div className="mt-2">
                  <img src={filePreview} alt="Preview" className="w-full rounded-md border border-gray-200 dark:border-gray-800" />
                </div>
              ) : null}
            </div>
          )}

          {/* Generate Mode */}
          {mode === 'generate' && isObject && (
            <>
              {/* Optional Reference Image */}
              <div>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Source Reference Image <span className="text-slate-500">(optional)</span>
                </label>
                <p className="text-xs text-slate-500 mb-2">
                  Upload a photo to generate a cleaner, studio-quality version.
                </p>
                <Input type="file" accept="image/*" onChange={handleReferenceFileChange} />
                {referencePreview && (
                  <div className="mt-2">
                    <img src={referencePreview} alt="Reference Preview" className="w-32 h-32 object-cover rounded-md border border-gray-200 dark:border-gray-800" />
                  </div>
                )}
              </div>

              {/* Generated Prompt */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Generation Prompt</label>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={generatePromptFromDescription}
                    disabled={!name.trim() || isGeneratingPrompt}
                    className="text-xs h-7"
                  >
                    {isGeneratingPrompt ? (
                      <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3 mr-1" />
                    )}
                    Auto-Generate
                  </Button>
                </div>
                <Textarea
                  value={generatedPrompt}
                  onChange={(e) => setGeneratedPrompt(e.target.value)}
                  placeholder="Image generation prompt will appear here..."
                  className="min-h-[80px]"
                />
              </div>
            </>
          )}
        </div>

        <DialogFooter className="flex justify-between gap-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting || isGeneratingImage}>
            Cancel
          </Button>
          {mode === 'upload' ? (
            <Button onClick={handleSubmit} disabled={isSubmitting || !name.trim()}>
              {isSubmitting ? 'Adding...' : 'Add Reference'}
            </Button>
          ) : (
            <Button 
              onClick={handleGenerateAndSubmit} 
              disabled={isGeneratingImage || !name.trim() || !generatedPrompt.trim()}
              className="bg-sf-primary hover:bg-sf-primary/80"
            >
              {isGeneratingImage ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4 mr-2" />
                  Generate & Add
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ObjectReferencePromptDialog({
  open,
  reference,
  projectId,
  artStyle,
  onClose,
  onUpdateReferenceImage,
}: {
  open: boolean
  reference: VisualReference | null
  projectId?: string
  artStyle?: string
  onClose: () => void
  onUpdateReferenceImage?: (type: 'scene' | 'object', referenceId: string, newImageUrl: string) => void | Promise<void>
}) {
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (reference && open) {
      setPrompt(buildObjectReferencePrompt(reference, artStyle))
    }
  }, [reference, open, artStyle])

  const handleGenerate = async () => {
    if (!reference || !prompt.trim() || !onUpdateReferenceImage) return
    setLoading(true)
    try {
      const response = await fetch('/api/vision/generate-object', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          artStyle,
          name: reference.name,
          description: reference.description || '',
          prompt: prompt.trim(),
          category: reference.category || 'other',
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate image')
      }
      await onUpdateReferenceImage('object', reference.id, data.imageUrl)
      toast.success('Prop reference image updated')
      onClose()
    } catch (error) {
      console.error('[ObjectReferencePromptDialog]', error)
      toast.error(error instanceof Error ? error.message : 'Generation failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && !loading && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Regenerate prop — {reference?.name}</DialogTitle>
          <DialogDescription>
            Adjust the prompt, then generate a new reference image (same controls as storyboard Prompt Builder).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Generation prompt</label>
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="min-h-[120px] text-sm"
            disabled={loading}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleGenerate} disabled={loading || !prompt.trim()} className="bg-sf-primary hover:bg-sf-primary/80">
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4 mr-2" />
                Generate
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function VisionReferencesSidebar(props: VisionReferencesSidebarProps) {
  const {
    projectId,
    seriesId,
    seriesTitle,
    seriesBibleVersion,
    projectBibleVersion,
    onReferenceLibrarySynced,
    characters,
    onRegenerateCharacter,
    onGenerateCharacter,
    onUploadCharacter,
    onApproveCharacter,
    onUpdateCharacterAttributes,
    onUpdateCharacterVoice,
    onUpdateCharacterEdgeVoice,
    onUpdateCharacterAppearance,
    onUpdateCharacterName,
    onUpdateCharacterRole,
    onUpdateCharacterWardrobe,
    onBatchUpdateWardrobes,
    onApplyWardrobeSyncDiffs,
    onAddCharacter,
    onRemoveCharacter,
    ttsProvider,
    uploadingRef,
    setUploadingRef,
    enableDrag = true,
    sceneReferences,
    objectReferences,
    onCreateReference,
    onRemoveReference,
    screenplayContext,
    scenes = [],
    backdropCharacters = [],
    onBackdropGenerated,
    onInsertBackdropSegment,
    onObjectGenerated,
    onObjectsAutoAdded,
    onMergeObjects,
    onDeleteDuplicateObjects,
    onDeleteAllObjectReferences,
    onIgnoreObjectDuplicates,
    objectDuplicateIgnores,
    onUpdateReferenceImage,
    onSaveObjectPrompt,
    onUpdateObjectReference,
    onEditCharacterImage,
    allScenes = [],
    duplicateCastCount = 0,
    onMergeDuplicateCast,
    // Scene reference image management props (new unified system)
    onGenerateSceneReferenceImage,
    onUploadSceneReferenceImage,
    onEditSceneReferenceImage,
    onAddSceneReferenceToLibrary,
    generatingReferenceForScene,
    // Legacy props (backward compatibility)
    onGenerateSceneImage,
    onUploadSceneImage,
    onEditSceneImage,
    onAddToReferenceLibrary,
    generatingImageForScene,
    onGenerateAllSceneImages,
    isGeneratingAllSceneImages = false,
    // Location references
    locationReferences = [],
    onUpdateLocationReferences,
    onRemoveLocationReference,
    onGenerateLocationImage,
    onGenerateLocationImageWithPrompt,
    onUploadLocationImage,
    onGenerateLocationVersion,
    onUploadLocationVersionImage,
    generatingLocationId,
    onGenerateSceneDirection,
    onExpressGenerateReferences,
    isExpressGeneratingReferences = false,
    onResetContinuityFromScript,
    isResettingContinuity = false,
    getLatestCharacters,
    getLatestLocations,
    hideTitle = false,
    layout = 'sidebar',
    initialTab,
    deepLink = null,
  } = props

  const splitLayout = layout === 'dialog'
  const tLibrary = useTranslations('production.foundation.referenceLibrary')
  const tLibraryAgent = useTranslations('production.libraryAgent')

  const [transferOpen, setTransferOpen] = useState(false)
  const [resetContinuityDialogOpen, setResetContinuityDialogOpen] = useState(false)
  const [preservePortraitsOnReset, setPreservePortraitsOnReset] = useState(false)
  const [transferDirection, setTransferDirection] =
    useState<ReferenceTransferDirection>('series_to_project')

  const seriesOutOfSync = Boolean(
    seriesId &&
      seriesBibleVersion &&
      projectBibleVersion &&
      seriesBibleVersion !== projectBibleVersion
  )

  const openTransfer = (direction: ReferenceTransferDirection) => {
    setTransferDirection(direction)
    setTransferOpen(true)
  }

  // Use new props if available, fall back to legacy props
  const handleGenerateSceneRef = onGenerateSceneReferenceImage || onGenerateSceneImage
  const handleUploadSceneRef = onUploadSceneReferenceImage || onUploadSceneImage
  const handleEditSceneRef = onEditSceneReferenceImage || onEditSceneImage
  const currentGeneratingScene = generatingReferenceForScene ?? generatingImageForScene
  const handleGenerateAllRefs = onGenerateAllSceneImages
  const isGeneratingAll = isGeneratingAllSceneImages

  // Count scenes with/without scene direction and references
  // NOTE: Only count actual sceneReferenceImageUrl - NOT storyboard images (imageUrl)
  // Scene references are environment-only shots without actors for production consistency
  const sceneReferenceStats = useMemo(() => {
    const withDirection = allScenes.filter(s => !!s.sceneDirection).length
    const withRefImage = allScenes.filter(s => !!s.sceneReferenceImageUrl).length
    return {
      total: allScenes.length,
      withDirection,
      withoutDirection: allScenes.length - withDirection,
      withRefImage,
      withoutRefImage: allScenes.length - withRefImage,
      allHaveDirection: withDirection === allScenes.length,
    }
  }, [allScenes])

  const voiceChip = useMemo(() => {
    const speaking = characters.filter((character) => character.type !== 'narrator')
    const total = speaking.length
    const assigned = speaking.filter((character) => character.voiceConfig).length
    return { total, assigned, ready: total === 0 || assigned === total }
  }, [characters])

  const [dialogType, setDialogType] = useState<VisualReferenceType | null>(null)
  const [isDialogOpen, setDialogOpen] = useState(false)
  const [isSubmitting, setSubmitting] = useState(false)
  const [isGeneratorModalOpen, setGeneratorModalOpen] = useState(false)
  
  // Image edit modal state
  const [imageEditModalOpen, setImageEditModalOpen] = useState(false)
  const [editingImageData, setEditingImageData] = useState<{
    url: string
    referenceId: string
    type: 'scene' | 'object' | 'character' | 'location'
    characterId?: string
    locationId?: string
    versionId?: string
  } | null>(null)

  // Handler for opening image edit modal
  const handleEditReferenceImage = (imageUrl: string, referenceId: string, type: 'scene' | 'object') => {
    setEditingImageData({ url: imageUrl, referenceId, type })
    setImageEditModalOpen(true)
  }

  // Handler for prop base or variation image edit (triggered from PropLibrary)
  const handleEditPropImage = (imageUrl: string, referenceId: string, versionId?: string) => {
    setEditingImageData({ url: imageUrl, referenceId, type: 'object', versionId })
    setImageEditModalOpen(true)
  }

  // Handler for character image edit (triggered from CharacterLibrary)
  const handleEditCharacterImage = (characterId: string, imageUrl: string) => {
    setEditingImageData({ url: imageUrl, referenceId: characterId, type: 'character', characterId })
    setImageEditModalOpen(true)
  }

  // Handler for location image edit (triggered from LocationLibrary)
  const handleEditLocationImage = (locationId: string, imageUrl: string, versionId?: string) => {
    setEditingImageData({ url: imageUrl, referenceId: locationId, type: 'location', locationId, versionId })
    setImageEditModalOpen(true)
  }

  // Handler for saving edited image
  const handleSaveEditedImage = async (newImageUrl: string) => {
    if (!editingImageData) return

    if (editingImageData.type === 'character' && editingImageData.characterId && onEditCharacterImage) {
      await onEditCharacterImage(editingImageData.characterId, newImageUrl)
    } else if (editingImageData.type === 'location' && editingImageData.locationId && onUpdateLocationReferences) {
      const sourceLocations = getLatestLocations?.() ?? locationReferences ?? []
      const updatedLocations = sourceLocations.map((loc) => {
        if (loc.id !== editingImageData.locationId) return loc
        if (editingImageData.versionId) {
          return patchLocationVersion(loc, editingImageData.versionId, {
            imageUrl: newImageUrl,
            needsImageRegen: false,
          })
        }
        return { ...loc, imageUrl: newImageUrl }
      })
      await onUpdateLocationReferences(updatedLocations)
    } else if (editingImageData.type === 'object' && editingImageData.versionId && onUpdateObjectReference) {
      const targetProp = objectReferences.find((o) => o.id === editingImageData.referenceId)
      if (targetProp) {
        const patched = patchPropVersion(targetProp, editingImageData.versionId, {
          imageUrl: newImageUrl,
          needsImageRegen: false,
        })
        const cascaded = withStaleDownstreamPropVersionsAfterVersionChange(
          patched,
          editingImageData.versionId
        )
        await onUpdateObjectReference(targetProp.id, { versions: cascaded.versions })
      }
    } else if (editingImageData.type === 'object') {
      const targetProp = objectReferences.find((o) => o.id === editingImageData.referenceId)
      if (targetProp?.versions?.length && onUpdateObjectReference) {
        const staled = withStalePropVersionsAfterBaseChange({
          ...targetProp,
          imageUrl: newImageUrl,
        })
        await onUpdateObjectReference(targetProp.id, {
          imageUrl: newImageUrl,
          versions: staled.versions,
        })
      } else if (onUpdateReferenceImage) {
        await onUpdateReferenceImage('object', editingImageData.referenceId, newImageUrl)
      }
    } else if (editingImageData.type === 'scene' && onUpdateReferenceImage) {
      await onUpdateReferenceImage('scene', editingImageData.referenceId, newImageUrl)
    }

    setImageEditModalOpen(false)
    setEditingImageData(null)
  }

  const handleOpenDialog = (type: VisualReferenceType) => {
    setDialogType(type)
    setDialogOpen(true)
  }

  const handleCloseDialog = () => {
    if (isSubmitting) return
    setDialogOpen(false)
    setDialogType(null)
  }

  const handleCreateReference = async (payload: { name: string; description?: string; file?: File | null }) => {
    if (!dialogType) return
    setSubmitting(true)
    try {
      await onCreateReference(dialogType, payload)
      setDialogOpen(false)
      setDialogType(null)
    } finally {
      setSubmitting(false)
    }
  }

  // Handle object image generation from dialog
  const handleGenerateObject = async (payload: { 
    name: string; 
    description: string; 
    prompt: string; 
    referenceFile?: File | null 
  }): Promise<{ imageUrl: string } | null> => {
    try {
      // Convert reference file to base64 if provided
      let referenceImageBase64: string | undefined
      if (payload.referenceFile) {
        const buffer = await payload.referenceFile.arrayBuffer()
        referenceImageBase64 = Buffer.from(buffer).toString('base64')
      }

      const response = await fetch('/api/vision/generate-object', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          artStyle: props.artStyle,
          name: payload.name,
          description: payload.description,
          prompt: payload.prompt,
          category: 'other',
          referenceImageBase64
        })
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to generate object')
      }

      const data = await response.json()

      // Add to references via onObjectGenerated
      if (onObjectGenerated) {
        await onObjectGenerated({
          name: payload.name,
          description: payload.description,
          imageUrl: data.imageUrl,
          category: 'other',
          importance: 'important',
          generationPrompt: payload.prompt,
          aiGenerated: true
        })
      }

      return { imageUrl: data.imageUrl }
    } catch (error) {
      console.error('[VisionReferencesSidebar] Generate object error:', error)
      return null
    }
  }

  const handleBackdropGenerated = (reference: { name: string; description?: string; imageUrl: string; sourceSceneNumber?: number; backdropMode: BackdropMode }) => {
    // Forward to parent handler if provided
    if (onBackdropGenerated) {
      onBackdropGenerated(reference)
    }
  }

  // Prepare scenes for ObjectSuggestionPanel
  const scenesForSuggestion = useMemo(
    () =>
      scenes.map((s, idx) => ({
        sceneNumber: s.scene_number ?? idx + 1,
        heading: typeof s.heading === 'string' ? s.heading : s.heading?.text,
        action: s.action,
        visualDescription: s.visualDescription || s.visual_description,
        description: s.description,
        beats: Array.isArray(s.beats) ? s.beats : undefined
      })),
    [scenes]
  )

  // How many beats handle each library object, recomputed from the script so
  // the card never shows a count that a script edit has since invalidated.
  const objectBeatCounts = useMemo(() => {
    if (objectReferences.length === 0) return new Map<string, number>()
    const slim = scenesForSuggestion.map((s, idx) => slimSceneForObjectUsage(s, idx))
    if (slim.every((s) => s.beats.length === 0)) return new Map<string, number>()
    return new Map(
      countObjectBeatReferences(
        slim,
        objectReferences.map((o) => o.name)
      ).map((usage) => [usage.key, usage.beatCount])
    )
  }, [scenesForSuggestion, objectReferences])

  // Declared before the filter memos. Reading these consts earlier is a
  // temporal-dead-zone crash in production (`Cannot access '…' before initialization`)
  // when the Reference Library dialog first renders.
  const [locationQuery, setLocationQuery] = useState('')
  const [locationSceneFilter, setLocationSceneFilter] = useState<LibrarySceneFilter>('all')
  const [objectQuery, setObjectQuery] = useState('')
  const [objectSceneFilter, setObjectSceneFilter] = useState<LibrarySceneFilter>('all')

  const visibleLocations = useMemo(
    () => filterLocationReferences(locationReferences, locationQuery, locationSceneFilter),
    [locationReferences, locationQuery, locationSceneFilter]
  )
  const visibleObjects = useMemo(
    () => filterObjectReferences(objectReferences, scenesForSuggestion, objectQuery, objectSceneFilter),
    [objectReferences, scenesForSuggestion, objectQuery, objectSceneFilter]
  )
  const locationFilterActive = locationQuery.trim().length > 0 || locationSceneFilter !== 'all'

  // Calculate scenes with/without images for storyboard tab
  const scenesWithImages = useMemo(() => {
    return allScenes.filter(s => !!s.imageUrl).length
  }, [allScenes])
  const scenesWithoutImages = allScenes.length - scenesWithImages

  // Same counts that gate frame generation, so the button here clears the gate.
  const referencesExpressStats = useMemo(() => {
    const readiness = resolveReferenceReadiness({
      characters,
      locationReferences,
      objectReferences,
    })
    return {
      cast: readiness.missingCast.length,
      locations: readiness.missingLocations.length,
      props: readiness.missingObjects.length,
      total: readiness.missingTotal,
    }
  }, [characters, locationReferences, objectReferences])

  const libraryRequiredActions = useMemo(
    () =>
      summarizeLibraryRequiredActions({
        characters,
        locationReferences,
        objectReferences,
      }),
    [characters, locationReferences, objectReferences]
  )

  const [castOpen, setCastOpen] = useState(false)
  const [showProTips, setShowProTips] = useState(false)
  const [activeReferenceTab, setActiveReferenceTab] = useState<'cast' | 'object' | 'locations'>(
    () => initialTab ?? firstLibraryTabWithRequiredWork(libraryRequiredActions)
  )
  const [pendingKindAgentRun, setPendingKindAgentRun] = useState<ReferenceExpressKind | null>(
    null
  )
  const [focusedObjectId, setFocusedObjectId] = useState<string | null>(null)

  useEffect(() => {
    if (initialTab) {
      setActiveReferenceTab(initialTab)
    }
  }, [initialTab])

  useEffect(() => {
    if (!deepLink) return
    setActiveReferenceTab(deepLink.tab)
    if (deepLink.tab === 'locations') {
      setLocationQuery('')
      setLocationSceneFilter('all')
    }
    if (deepLink.tab === 'object') {
      setObjectQuery('')
      setObjectSceneFilter('all')
      if (deepLink.objectId) {
        setFocusedObjectId(deepLink.objectId)
        setTimeout(() => {
          document.getElementById(`object-reference-${deepLink.objectId}`)?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          })
        }, 60)
      }
    }
  }, [
    deepLink?.tab,
    deepLink?.characterId,
    deepLink?.wardrobeId,
    deepLink?.locationId,
    deepLink?.versionId,
    deepLink?.objectId,
    deepLink?.nonce,
  ])

  const consumePendingKindAgentRun = useCallback(() => {
    setPendingKindAgentRun(null)
  }, [])

  const handleRunPrimaryLibraryAction = useCallback(() => {
    if (!libraryRequiredActions.primaryAction || !onExpressGenerateReferences) return
    if (isExpressGeneratingReferences || pendingKindAgentRun) return
    const tab = libraryTabForPrimaryAction(
      libraryRequiredActions.primaryAction,
      libraryRequiredActions
    )
    setActiveReferenceTab(tab)
    const pending = pendingKindAgentRunForAction(libraryRequiredActions.primaryAction)
    if (pending) {
      setPendingKindAgentRun(pending)
      return
    }
    setReferenceExpressDialogOpen(true)
  }, [
    libraryRequiredActions,
    onExpressGenerateReferences,
    isExpressGeneratingReferences,
    pendingKindAgentRun,
  ])

  useEffect(() => {
    const handler = (e: CustomEvent<{ tab?: 'cast' | 'object' | 'locations' }>) => {
      const tab = e.detail?.tab
      if (tab === 'cast' || tab === 'object' || tab === 'locations') {
        setActiveReferenceTab(tab)
      }
    }
    window.addEventListener('reference-library:open-tab' as any, handler)
    return () => window.removeEventListener('reference-library:open-tab' as any, handler)
  }, [])
  const [objectRegenerateTarget, setObjectRegenerateTarget] = useState<VisualReference | null>(null)
  const [objectDirectorTarget, setObjectDirectorTarget] = useState<VisualReference | null>(null)
  const [referenceExpressDialogOpen, setReferenceExpressDialogOpen] = useState(false)

  // Reference tabs matching ScriptPanel folder tab style (Storyboard removed - handled in main panel)
  // Scene tab now shows allScenes count (per-scene references) instead of just manual sceneReferences
  const referenceTabs = [
    { key: 'cast' as const, label: 'Cast', icon: <Users className="w-3.5 h-3.5" />, count: characters.length },
    { key: 'locations' as const, label: 'Locations', icon: <MapPin className="w-3.5 h-3.5" />, count: locationReferences.length },
    { key: 'object' as const, label: 'Props', icon: <Package className="w-3.5 h-3.5" />, count: objectReferences.length },
  ]

  const linkedAssetIds = useMemo(() => {
    const ids = new Set<string>()
    for (const c of characters) {
      if (c.libraryAssetId) ids.add(c.libraryAssetId)
    }
    for (const l of locationReferences) {
      if (l.libraryAssetId) ids.add(l.libraryAssetId)
    }
    for (const o of objectReferences) {
      if (o.libraryAssetId) ids.add(o.libraryAssetId)
    }
    return ids
  }, [characters, locationReferences, objectReferences])

  const linkAssetToProject = async (assetId: string) => {
    if (!projectId) return
    await fetch('/api/reference-library/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId, projectId, addedBy: 'user' }),
    })
  }

  const handleAddCharacterFromLibrary = async (asset: ReferenceAssetRecord) => {
    if (!onAddCharacter) return
    await linkAssetToProject(asset.id)
    const char = libraryAssetToCharacter(asset)
    onAddCharacter(char as Parameters<NonNullable<typeof onAddCharacter>>[0])
    toast.success(`Added ${asset.name} to this production`)
  }

  const handleAddLocationFromLibrary = async (asset: ReferenceAssetRecord) => {
    if (!onUpdateLocationReferences) return
    await linkAssetToProject(asset.id)
    const loc = libraryAssetToLocation(asset)
    const exists = locationReferences.some(
      (l) => l.libraryAssetId === asset.id || l.id === loc.id
    )
    if (!exists) {
      onUpdateLocationReferences([...locationReferences, loc])
      toast.success(`Added ${asset.name} to this production`)
    }
  }

  const handleAddPropFromLibrary = async (asset: ReferenceAssetRecord) => {
    if (!onCreateReference) return
    await linkAssetToProject(asset.id)
    const prop = libraryAssetToProp(asset)
    const exists = objectReferences.some(
      (o) => o.libraryAssetId === asset.id || o.id === prop.id
    )
    if (!exists) {
      onCreateReference(prop)
      toast.success(`Added ${asset.name} to this production`)
    }
  }

  return (
    <DndContext>
      <TooltipProvider delayDuration={300}>
      <div className={`flex flex-col flex-1 min-h-0 ${layout === 'dialog' ? 'h-full' : ''}`}>
        {/* Title / toolbar */}
        <div className="flex flex-col gap-2 flex-shrink-0 pb-2 pr-8">
          <div className="flex items-center gap-2 flex-wrap">
            {layout === 'dialog' ? (
              <DialogHeader className="flex-row items-center gap-2 space-y-0 p-0 text-left">
                <DialogTitle className="text-lg font-bold text-white leading-none">
                  {tLibrary('title')}
                </DialogTitle>
              </DialogHeader>
            ) : !hideTitle ? (
              <h4 className="font-bold text-lg tracking-tight text-gray-900 dark:text-white leading-none">
                {tLibrary('title')}
              </h4>
            ) : null}
            {seriesId && seriesTitle ? (
              <span
                className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[160px]"
                title={seriesTitle}
              >
                {seriesTitle}
              </span>
            ) : null}
            <div className="ml-auto flex items-center gap-2 flex-shrink-0">
              <ShareContinuityDialog
                projectId={projectId}
                onPromoted={onReferenceLibrarySynced}
              />
              {onResetContinuityFromScript && allScenes.length > 0 && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setResetContinuityDialogOpen(true)}
                      disabled={isResettingContinuity || isExpressGeneratingReferences}
                      className="h-7 text-xs font-medium border-zinc-600 text-zinc-200 hover:bg-zinc-800"
                    >
                      {isResettingContinuity ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5 mr-1" />
                      )}
                      {isResettingContinuity ? 'Resetting…' : 'Reset from Script'}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs">
                    Clear orphaned Continuity items and rebuild Cast, Wardrobes, Locations, and Props strictly from the current script.
                  </TooltipContent>
                </Tooltip>
              )}
              {onExpressGenerateReferences && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setReferenceExpressDialogOpen(true)}
                      disabled={isExpressGeneratingReferences}
                      title={tLibraryAgent('tooltip')}
                      className={`h-7 text-xs font-medium ${
                        referencesExpressStats.total > 0
                          ? 'bg-amber-500 text-zinc-950 border-amber-400 hover:bg-amber-400 hover:border-amber-300'
                          : ''
                      }`}
                    >
                      {isExpressGeneratingReferences ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                      ) : (
                        <Zap className="w-3.5 h-3.5 mr-1" />
                      )}
                      {isExpressGeneratingReferences
                        ? 'Generating…'
                        : referencesExpressStats.total > 0
                          ? `Library Agent (${referencesExpressStats.total})`
                          : 'Library Agent'}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs">
                    {tLibraryAgent('tooltip')}
                  </TooltipContent>
                </Tooltip>
              )}
              {voiceChip.total > 0 && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full ${
                    voiceChip.ready
                      ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                      : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  }`}
                >
                  {voiceChip.ready ? (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Voices ready
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Voices {voiceChip.assigned}/{voiceChip.total}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
          {seriesId && projectId ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openTransfer('series_to_project')}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium border border-zinc-600 text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                {seriesOutOfSync ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                ) : null}
                <Download className="w-3.5 h-3.5" />
                Import from series
              </button>
              <button
                type="button"
                onClick={() => openTransfer('project_to_series')}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium border border-zinc-600 text-zinc-200 hover:bg-zinc-800 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share to series
              </button>
              {projectBibleVersion ? (
                <span className="text-[10px] text-gray-500 ml-auto">
                  Synced · v{projectBibleVersion}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {libraryRequiredActions.primaryAction &&
        libraryRequiredActions.primaryAction !== 'library' ? (
          <ReferenceLibraryNextActionBanner
            summary={libraryRequiredActions}
            onRun={handleRunPrimaryLibraryAction}
            disabled={!onExpressGenerateReferences}
            isRunning={isExpressGeneratingReferences || pendingKindAgentRun != null}
          />
        ) : null}

        <ProductTabList
          tabs={referenceTabs.map((tab) => ({
            key: tab.key,
            label: tab.label,
            icon: tab.icon,
            count: tab.count,
            attention: libraryRequiredActions.tabAttention[tab.key],
          }))}
          activeKey={activeReferenceTab}
          onChange={(key) => setActiveReferenceTab(key as 'cast' | 'object' | 'locations')}
          accent="product"
          trailing={
            activeReferenceTab === 'cast' ? (
              <button
                type="button"
                onClick={() => setShowProTips((prev) => !prev)}
                className="p-1 rounded-full hover:bg-blue-500/10 text-blue-400 hover:text-blue-300 transition-colors flex-shrink-0"
                title={showProTips ? 'Hide Pro Tips' : 'Show Pro Tips'}
              >
                <Info className="w-3 h-3" />
              </button>
            ) : null
          }
        />
        
        {/* Tab Content — cast name tabs stay put; the card scrolls */}
        <div
          data-vision-scroll-panel
          className={
            activeReferenceTab === 'cast' && layout === 'dialog'
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden gap-3'
              : 'flex-1 overflow-y-auto min-h-0 space-y-3'
          }
        >
          {/* Cast Tab Content */}
          {activeReferenceTab === 'cast' && (
            <>
            <div className="shrink-0">
            <ReferenceLibraryScopePanel
              projectId={projectId}
              seriesId={seriesId}
              kind="character"
              linkedAssetIds={linkedAssetIds}
              onAddFromLibrary={handleAddCharacterFromLibrary}
            />
            <VerifiedAvatarHandlesBar
              projectId={projectId}
              characters={characters as Array<Record<string, unknown>>}
            />
            </div>
            <CharacterLibrary
              projectId={projectId}
              defaultArtStyle={props.artStyle || props.defaultArtStyle}
              characters={characters}
              scenes={scenes}
              onRegenerateCharacter={onRegenerateCharacter}
              onGenerateCharacter={onGenerateCharacter}
              onUploadCharacter={onUploadCharacter}
              onApproveCharacter={onApproveCharacter}
              onUpdateCharacterAttributes={onUpdateCharacterAttributes}
              onUpdateCharacterVoice={onUpdateCharacterVoice}
              onUpdateCharacterAppearance={onUpdateCharacterAppearance}
              onUpdateCharacterName={onUpdateCharacterName}
              onUpdateCharacterRole={onUpdateCharacterRole}
              onUpdateCharacterWardrobe={onUpdateCharacterWardrobe}
              onBatchUpdateWardrobes={onBatchUpdateWardrobes}
              onApplyWardrobeSyncDiffs={onApplyWardrobeSyncDiffs}
              onAddCharacter={onAddCharacter}
              onRemoveCharacter={onRemoveCharacter}
              duplicateCastCount={duplicateCastCount}
              onMergeDuplicateCast={onMergeDuplicateCast}
              onEditCharacterImage={handleEditCharacterImage}
              onApplyEnhancedReference={props.onApplyEnhancedReference}
              voiceAssignmentProvider="google"
              ttsProvider={ttsProvider}
              uploadingRef={uploadingRef}
              setUploadingRef={setUploadingRef}
              enableDrag={enableDrag}
              compact
              layout={layout}
              showProTips={showProTips}
              screenplayContext={screenplayContext}
              onExpressGenerateReferences={onExpressGenerateReferences}
              isExpressGeneratingReferences={isExpressGeneratingReferences}
              getLatestCharacters={getLatestCharacters}
              pendingKindAgentRun={pendingKindAgentRun}
              onPendingKindAgentRunConsumed={consumePendingKindAgentRun}
              focusTarget={
                deepLink?.tab === 'cast'
                  ? {
                      characterId: deepLink.characterId,
                      wardrobeId: deepLink.wardrobeId,
                      nonce: deepLink.nonce ?? 1,
                    }
                  : null
              }
            />
            </>
          )}
          
          {/* Locations Tab Content - Intelligent Location Library */}
          {activeReferenceTab === 'locations' && (
            <>
            <ReferenceLibraryScopePanel
              projectId={projectId}
              seriesId={seriesId}
              kind="location"
              linkedAssetIds={linkedAssetIds}
              onAddFromLibrary={handleAddLocationFromLibrary}
            />
            <ReferenceLibraryLookupBar
              kind="locations"
              query={locationQuery}
              onQueryChange={setLocationQuery}
              filter={locationSceneFilter}
              onFilterChange={setLocationSceneFilter}
              scenes={scenes}
            />
            {locationFilterActive && visibleLocations.length === 0 ? (
              <div className="text-sm text-gray-500 border border-dashed border-gray-700/60 rounded-lg py-6 text-center">
                {libraryFilterEmptyMessage('locations', locationSceneFilter, locationQuery)}
              </div>
            ) : (
            <LocationLibrary
              defaultArtStyle={props.artStyle || props.defaultArtStyle}
              locationReferences={visibleLocations}
              scenes={allScenes}
              onUpdateLocations={(locations) => onUpdateLocationReferences?.(locations)}
              onRemoveLocation={(id) => onRemoveLocationReference?.(id)}
              onGenerateLocationImage={onGenerateLocationImage}
              onGenerateLocationImageWithPrompt={onGenerateLocationImageWithPrompt}
              onEditLocationImage={handleEditLocationImage}
              onUploadLocationImage={onUploadLocationImage}
              onGenerateLocationVersion={onGenerateLocationVersion}
              onUploadLocationVersionImage={onUploadLocationVersionImage}
              generatingLocationId={generatingLocationId}
              screenplayContext={screenplayContext}
              splitLayout={splitLayout}
              projectId={projectId}
              onExpressGenerateReferences={onExpressGenerateReferences}
              isExpressGeneratingReferences={isExpressGeneratingReferences}
              getLatestLocations={getLatestLocations}
              pendingKindAgentRun={pendingKindAgentRun}
              onPendingKindAgentRunConsumed={consumePendingKindAgentRun}
              catalogPropNames={objectReferences.map((o) => o.name).filter(Boolean)}
              onGenerateSceneDirection={onGenerateSceneDirection}
              focusTarget={
                deepLink?.tab === 'locations'
                  ? {
                      locationId: deepLink.locationId,
                      versionId: deepLink.versionId,
                      nonce: deepLink.nonce ?? 1,
                    }
                  : null
              }
            />
            )}
            </>
          )}
          
          {/* Object Tab Content */}
          {activeReferenceTab === 'object' && (
            <div className="space-y-3">
              <ReferenceLibraryScopePanel
                projectId={projectId}
                seriesId={seriesId}
                kind="prop"
                linkedAssetIds={linkedAssetIds}
                onAddFromLibrary={handleAddPropFromLibrary}
              />
              <ReferenceLibraryLookupBar
                kind="objects"
                query={objectQuery}
                onQueryChange={setObjectQuery}
                filter={objectSceneFilter}
                onFilterChange={setObjectSceneFilter}
                scenes={scenes}
              />
              {/* AI Object Suggestions Panel */}
              {((scenesForSuggestion.length > 0 ||
                objectReferences.length > 1 ||
                libraryRequiredActions.objectCount > 0 ||
                pendingKindAgentRun === 'prop') &&
                onObjectGenerated) && (
                <ObjectSuggestionPanel
                  projectId={projectId}
                  artStyle={props.artStyle || props.defaultArtStyle}
                  scenes={scenesForSuggestion}
                  existingObjects={objectReferences}
                  onObjectGenerated={onObjectGenerated}
                  onObjectsAutoAdded={onObjectsAutoAdded}
                  onMergeObjects={onMergeObjects}
                  onDeleteDuplicateObjects={onDeleteDuplicateObjects}
                  onIgnoreObjectDuplicates={onIgnoreObjectDuplicates}
                  objectDuplicateIgnores={objectDuplicateIgnores}
                  onExpressGenerateReferences={onExpressGenerateReferences}
                  isExpressGeneratingReferences={isExpressGeneratingReferences}
                  pendingKindAgentRun={pendingKindAgentRun}
                  onPendingKindAgentRunConsumed={consumePendingKindAgentRun}
                  compact
                />
              )}
              
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenDialog('object')}
                  className="flex-1"
                >
                  <Plus className="w-4 h-4 mr-1" />
                  Add Prop
                </Button>
                {objectReferences.length > 0 && onDeleteAllObjectReferences && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const count = objectReferences.length
                      if (
                        !window.confirm(
                          `Remove all ${count} prop reference${count === 1 ? '' : 's'} from this project? Shot prop links will be cleared. This cannot be undone.`
                        )
                      ) {
                        return
                      }
                      void onDeleteAllObjectReferences()
                    }}
                    className="text-red-300 border-red-800/70 hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4 mr-1" />
                    Delete all
                  </Button>
                )}
              </div>
              {objectReferences.length > 1 && (
                <p className="text-[10px] text-slate-500">
                  Delete all is a cleanup for libraries created before duplicate names were collapsed.
                </p>
              )}
              {objectReferences.length === 0 ? (
                <div className="text-sm text-gray-500 border border-dashed border-gray-700/60 rounded-lg py-6 text-center">
                  No props yet. Add props or set pieces for this scene.
                </div>
              ) : visibleObjects.length === 0 ? (
                <div className="text-sm text-gray-500 border border-dashed border-gray-700/60 rounded-lg py-6 text-center">
                  {libraryFilterEmptyMessage('objects', objectSceneFilter, objectQuery)}
                </div>
              ) : (
                <PropLibrary
                  objectReferences={visibleObjects}
                  scenes={allScenes as Array<Record<string, unknown>>}
                  objectBeatCounts={objectBeatCounts}
                  projectId={projectId}
                  artStyle={props.artStyle || props.defaultArtStyle}
                  screenplayContext={screenplayContext}
                  splitLayout={splitLayout}
                  onRemoveProp={(refId) => onRemoveReference('object', refId)}
                  onUpdateObjectReference={onUpdateObjectReference}
                  onUpdateReferenceImage={onUpdateReferenceImage}
                  onEditPropImage={handleEditPropImage}
                  onOpenObjectPromptDialog={(ref) => setObjectRegenerateTarget(ref)}
                  onOpenObjectDirector={(ref) => setObjectDirectorTarget(ref)}
                  focusTarget={
                    deepLink?.tab === 'object'
                      ? {
                          objectId: deepLink.objectId ?? focusedObjectId ?? undefined,
                          versionId: deepLink.versionId,
                          nonce: deepLink.nonce ?? 1,
                        }
                      : focusedObjectId
                        ? { objectId: focusedObjectId, nonce: 0 }
                        : null
                  }
                />
              )}
            </div>
          )}
        </div>
      </div>
      </TooltipProvider>

      <ObjectReferencePromptDialog
        open={!!objectRegenerateTarget}
        reference={objectRegenerateTarget}
        projectId={projectId}
        artStyle={props.artStyle || props.defaultArtStyle}
        onClose={() => setObjectRegenerateTarget(null)}
        onUpdateReferenceImage={onUpdateReferenceImage}
      />

      {objectDirectorTarget && (
        <ReferenceStillDirectorDialog
          open
          onOpenChange={(next) => {
            if (!next) setObjectDirectorTarget(null)
          }}
          projectId={projectId}
          kind="object"
          label={objectDirectorTarget.name}
          currentPrompt={seedObjectDirectorPrompt(
            objectDirectorTarget,
            props.artStyle || props.defaultArtStyle
          )}
          context={{
            name: objectDirectorTarget.name,
            description: objectDirectorTarget.description,
            category: objectDirectorTarget.category,
          }}
          onSave={async ({ prompt, generate }) => {
            await onSaveObjectPrompt?.(objectDirectorTarget.id, prompt)
            if (!generate || !onUpdateReferenceImage) return
            const response = await fetch('/api/vision/generate-object', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                projectId,
                artStyle: props.artStyle || props.defaultArtStyle,
                name: objectDirectorTarget.name,
                description: objectDirectorTarget.description || '',
                prompt,
                category: objectDirectorTarget.category || 'other',
              }),
            })
            const data = await response.json()
            if (!response.ok) {
              toast.error(data.error || 'Failed to generate image')
              return
            }
            await onUpdateReferenceImage('object', objectDirectorTarget.id, data.imageUrl)
            toast.success('Prop reference image updated')
          }}
        />
      )}

      <AddReferenceDialog
        open={isDialogOpen}
        onClose={handleCloseDialog}
        onSubmit={handleCreateReference}
        onGenerateObject={dialogType === 'object' ? handleGenerateObject : undefined}
        type={dialogType}
        isSubmitting={isSubmitting}
      />
      
      {/* Backdrop Generator Modal */}
      <BackdropGeneratorModal
        open={isGeneratorModalOpen}
        onClose={() => setGeneratorModalOpen(false)}
        scenes={scenes}
        characters={backdropCharacters}
        onGenerated={handleBackdropGenerated}
      />

      {/* Image Edit Modal */}
      {editingImageData && (
        <ImageEditModal
          open={imageEditModalOpen}
          onOpenChange={(open) => {
            setImageEditModalOpen(open)
            if (!open) setEditingImageData(null)
          }}
          imageUrl={editingImageData.url}
          imageType={editingImageData.type === 'character' ? 'character' : editingImageData.type === 'location' ? 'scene' : editingImageData.type}
          onSave={handleSaveEditedImage}
          title={`Edit ${editingImageData.type === 'location' ? 'Location' : editingImageData.type.charAt(0).toUpperCase() + editingImageData.type.slice(1)} Image`}
          // For character edits, pass the character's image as subject reference for identity preservation
          subjectReference={editingImageData.type === 'character' && editingImageData.characterId ? (() => {
            const character = characters.find(c => c.id === editingImageData.characterId)
            return character?.referenceImage ? {
              imageUrl: character.referenceImage,
              description: character.name || 'character'
            } : undefined
          })() : undefined}
        />
      )}

      <LibraryAgentConfirmDialog
        open={referenceExpressDialogOpen}
        onOpenChange={setReferenceExpressDialogOpen}
        characters={characters}
        locations={locationReferences}
        objects={objectReferences}
        isRunning={isExpressGeneratingReferences}
        onConfirm={(itemKeys) => {
          setReferenceExpressDialogOpen(false)
          if (!onExpressGenerateReferences || itemKeys.length === 0) return
          void onExpressGenerateReferences({ itemKeys }).catch((err) => {
            console.error('[VisionReferencesSidebar] Reference Express failed:', err)
          })
        }}
      />

      {seriesId && projectId ? (
        <ReferenceTransferDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          seriesId={seriesId}
          projectId={projectId}
          seriesTitle={seriesTitle}
          initialDirection={transferDirection}
          onComplete={onReferenceLibrarySynced}
        />
      ) : null}

      <Dialog
        open={resetContinuityDialogOpen}
        onOpenChange={(open) => {
          if (!isResettingContinuity) {
            setResetContinuityDialogOpen(open)
          }
        }}
      >
        <DialogContent className="max-w-md bg-gray-900 border-gray-700 text-gray-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <RotateCcw className="w-4 h-4 text-amber-400" />
              Reset Continuity Library from Script
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-300 leading-relaxed">
              Rebuilds Cast, Wardrobes, Locations, and Props strictly from your current script ({allScenes.length}{' '}
              {allScenes.length === 1 ? 'scene' : 'scenes'}), removing unused entries and repairing all scene and shot cross-references.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <ul className="text-xs text-gray-400 space-y-1.5 list-disc pl-4">
              <li>Removes orphaned characters, duplicate age variants, unused locations, and stale props.</li>
              <li>Extracts every character, location state, and recurring prop active in the script.</li>
              <li>Re-binds all dialogue, storyboard beat, and clip reference links cleanly.</li>
            </ul>

            <label className="flex items-start gap-2.5 p-2.5 rounded-md border border-gray-700 bg-gray-800/70 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={preservePortraitsOnReset}
                onChange={(e) => setPreservePortraitsOnReset(e.target.checked)}
                disabled={isResettingContinuity}
                className="mt-0.5 rounded border-gray-600 bg-gray-900 text-cyan-500 focus:ring-cyan-500"
              />
              <span className="text-xs text-gray-200 leading-snug">
                Keep existing portraits &amp; assigned voices for characters, locations, and props whose names still match the script
              </span>
            </label>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setResetContinuityDialogOpen(false)}
              disabled={isResettingContinuity}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isResettingContinuity || !onResetContinuityFromScript}
              onClick={async () => {
                if (!onResetContinuityFromScript) return
                try {
                  await onResetContinuityFromScript({
                    preservePortraitsAndVoices: preservePortraitsOnReset,
                  })
                  setResetContinuityDialogOpen(false)
                } catch (err) {
                  console.error('[ResetContinuity] Failed:', err)
                }
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white"
            >
              {isResettingContinuity ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Rebuilding from Script…
                </>
              ) : (
                <>
                  <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                  Reset Continuity
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DndContext>
  )
}



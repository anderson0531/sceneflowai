'use client'

import React, { useEffect, useState, useRef } from 'react'
import { ImageIcon, Sparkles, Upload, Download, Wand2, Loader2, CheckCircle2, RefreshCw, FolderPlus, Trash2, AlertTriangle, SlidersHorizontal, Maximize2, Minimize2, Zap, Clapperboard, LifeBuoy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { saveImageFile } from '@/lib/download/saveFile'
import { isImageContentPolicyError, isStillPolicyImageError } from '@/lib/generation/stillPolicy'
import { evaluateGenerationError } from '@/lib/errors/generationErrorIntelligence'
import { openSupportErrorReport } from '@/components/vision/ReportGenerationErrorDialog'
import {
  DeferredImageSkeleton,
  isDeferredImageUrl,
  isDisplayableImageUrl,
} from '@/components/vision/DeferredImageSkeleton'
import type { MediaVersion } from '@/lib/storyboard/mediaVersions'

export interface SceneImageFrameProps {
  sceneIdx: number
  sceneNumber: number
  imageUrl?: string | null
  /** When true, imageUrl is a borrowed establishing/anchor shot — not this frame's own cut. */
  isPlaceholder?: boolean
  /** Highlight when this frame drives the large scene preview. */
  isSelected?: boolean
  onSelect?: () => void
  isGenerating?: boolean
  onGenerate: () => void
  /** Open Direct prompt builder for this frame. */
  onDirect?: () => void
  /** Open Director — rewrite and save the still prompt. */
  onDirector?: () => void
  onUpload: (file: File) => void
  onEdit?: (imageUrl: string) => void
  onDelete?: () => void
  onAddToReferenceLibrary?: (imageUrl: string, name: string, sceneNumber: number) => void
  /** Compact mode for storyboard strip — icon-only controls */
  compact?: boolean
  /** Show as a card with border */
  showBorder?: boolean
  /** Label to display in header */
  label?: string
  /** draft | final — shown when frame has its own image */
  imageTier?: 'draft' | 'final'
  /** Beat planner role (e.g. title_reveal, opening). */
  beatRole?: string
  /** 1-based beat number for beat-backed storyboard frames. */
  beatNumber?: number
  /** Image generation prompt used for this frame. */
  imagePrompt?: string
  /** @deprecated References moved into Direct prompt builder */
  onReviewReferences?: () => void
  /** When false, hide generate/upload/edit controls (navigation + prompt only). */
  showControls?: boolean
  /** compact = small overlay buttons; comfortable = larger hero controls */
  controlsVariant?: 'compact' | 'comfortable'
  /** Keep action bar visible without hover (hero preview). */
  alwaysShowControls?: boolean
  /** Max lines for prompt preview in footer (hero uses more). */
  promptLineClamp?: number
  /** Show a fullscreen control and keep the preview from filling the section. */
  expandable?: boolean
  /** Show the whole frame inside the preview instead of cropping it. */
  containMedia?: boolean
  /** Override empty-state primary button label (e.g. Generate Scene). */
  generateLabel?: string
  /** Override the still-generate control title (e.g. Generate start frame). */
  generateTitle?: string
  /** Amber control title. Pre-Vis default is Direct Frame; Video passes Direct Video. */
  directTitle?: string
  /** Teal control title. Pre-Vis default is Director; Video passes Direction. */
  directorTitle?: string
  /** Purple edit control title. */
  editTitle?: string
  /** Upload control title. */
  uploadTitle?: string
  /** File picker filter. Pre-Vis stays image/*; Video passes video/*. */
  uploadAccept?: string
  /** Use Zap icon instead of Sparkles on the empty-state generate button. */
  useExpressGenerateIcon?: boolean
  /** Persisted generation error when this frame failed Express/manual gen. */
  imageError?: string
  /** Direction/prompt changed after this frame was generated. Regen is optional. */
  promptChanged?: boolean
  /**
   * Why this frame cannot be generated yet (e.g. undrawn references). When set,
   * the generate and Direct affordances are disabled and explain themselves.
   */
  generateBlockedReason?: string
  imageVersions?: MediaVersion[]
  imageVersionId?: string
  onRestoreVersion?: (versionId: string) => void
  className?: string
}

function CompactIconButton({
  onClick,
  disabled,
  title,
  className,
  children,
  size = 'compact',
}: {
  onClick: (e: React.MouseEvent) => void
  disabled?: boolean
  title: string
  className: string
  children: React.ReactNode
  size?: 'compact' | 'comfortable'
}) {
  const sizeClass = size === 'comfortable' ? 'h-10 w-10' : 'h-7 w-7'
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          className={`${sizeClass} flex items-center justify-center rounded-full transition-colors disabled:opacity-50 ${className}`}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">
        {title}
      </TooltipContent>
    </Tooltip>
  )
}

function CompactActionBar({
  hasImage,
  imageUrl,
  isGenerating,
  onGenerate,
  onDirect,
  onDirector,
  onUpload,
  onDownload,
  onEdit,
  onDelete,
  onAddToReferenceLibrary,
  sceneNumber,
  alwaysVisible = false,
  controlsVariant = 'compact',
  generateBlockedReason,
  generateTitle,
  directTitle,
  directorTitle,
  editTitle,
  uploadTitle,
}: {
  hasImage: boolean
  imageUrl?: string | null
  isGenerating?: boolean
  onGenerate: () => void
  onDirect?: () => void
  onDirector?: () => void
  onUpload: () => void
  onDownload?: () => void
  onEdit?: (imageUrl: string) => void
  onDelete?: () => void
  onAddToReferenceLibrary?: (imageUrl: string, name: string, sceneNumber: number) => void
  sceneNumber: number
  alwaysVisible?: boolean
  controlsVariant?: 'compact' | 'comfortable'
  generateBlockedReason?: string
  generateTitle?: string
  directTitle?: string
  directorTitle?: string
  editTitle?: string
  uploadTitle?: string
}) {
  const iconClass =
    controlsVariant === 'comfortable' ? 'w-5 h-5 text-white' : 'w-3.5 h-3.5 text-white'
  const buttonSize = controlsVariant === 'comfortable' ? 'comfortable' : 'compact'

  return (
    <div
      className={`absolute inset-0 flex flex-wrap items-center justify-center gap-1.5 p-1.5 bg-black/50 ${
        alwaysVisible
          ? 'opacity-100'
          : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
      } transition-opacity`}
      onClick={(e) => e.stopPropagation()}
    >
      <CompactIconButton
        onClick={(e) => {
          e.stopPropagation()
          onGenerate()
        }}
        disabled={isGenerating || !!generateBlockedReason}
        title={
          generateBlockedReason ||
          generateTitle ||
          (hasImage ? 'Regenerate' : 'Generate')
        }
        className="bg-indigo-600/90 hover:bg-indigo-500"
        size={buttonSize}
      >
        {isGenerating ? (
          <Loader2 className={`${iconClass} animate-spin`} />
        ) : hasImage ? (
          <RefreshCw className={iconClass} />
        ) : (
          <Sparkles className={iconClass} />
        )}
      </CompactIconButton>

      {onDirect && (
        <CompactIconButton
          onClick={(e) => {
            e.stopPropagation()
            onDirect()
          }}
          disabled={isGenerating || !!generateBlockedReason}
          title={generateBlockedReason || directTitle || 'Direct Frame'}
          className="bg-amber-600/90 hover:bg-amber-500"
          size={buttonSize}
        >
          <SlidersHorizontal className={iconClass} />
        </CompactIconButton>
      )}

      {onDirector && (
        <CompactIconButton
          onClick={(e) => {
            e.stopPropagation()
            onDirector()
          }}
          disabled={isGenerating || !!generateBlockedReason}
          title={generateBlockedReason || directorTitle || 'Director'}
          className="bg-teal-600/90 hover:bg-teal-500"
          size={buttonSize}
        >
          <Clapperboard className={iconClass} />
        </CompactIconButton>
      )}

      {onEdit && hasImage && imageUrl && (
        <CompactIconButton
          onClick={(e) => {
            e.stopPropagation()
            onEdit(imageUrl)
          }}
          title={editTitle || 'Edit'}
          className="bg-purple-600/90 hover:bg-purple-500"
          size={buttonSize}
        >
          <Wand2 className={iconClass} />
        </CompactIconButton>
      )}

      {onAddToReferenceLibrary && hasImage && imageUrl && (
        <CompactIconButton
          onClick={(e) => {
            e.stopPropagation()
            onAddToReferenceLibrary(imageUrl, `Scene ${sceneNumber} Reference`, sceneNumber)
          }}
          title="Save to library"
          className="bg-cyan-600/90 hover:bg-cyan-500"
          size={buttonSize}
        >
          <FolderPlus className={iconClass} />
        </CompactIconButton>
      )}

      <CompactIconButton
        onClick={(e) => {
          e.stopPropagation()
          onUpload()
        }}
        title={uploadTitle || 'Upload'}
        className="bg-emerald-600/90 hover:bg-emerald-500"
        size={buttonSize}
      >
        <Upload className={iconClass} />
      </CompactIconButton>

      {onDownload && hasImage && imageUrl && (
        <CompactIconButton
          onClick={(e) => {
            e.stopPropagation()
            onDownload()
          }}
          title="Download image"
          className="bg-sky-600/90 hover:bg-sky-500"
          size={buttonSize}
        >
          <Download className={iconClass} />
        </CompactIconButton>
      )}

      {onDelete && (
        <CompactIconButton
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          title="Delete"
          className="bg-red-600/90 hover:bg-red-500"
          size={buttonSize}
        >
          <Trash2 className={iconClass} />
        </CompactIconButton>
      )}
    </div>
  )
}

function formatBeatRoleLabel(beatRole?: string): string | null {
  if (!beatRole) return null
  if (beatRole === 'establishing') return 'Establishing'
  if (beatRole === 'title_reveal') return 'Title'
  if (beatRole === 'credit') return 'Credit'
  if (beatRole === 'opening') return 'Opening'
  if (beatRole === 'dissolve') return 'Dissolve'
  if (beatRole === 'climax') return 'Climax'
  if (beatRole === 'progression') return 'Progression'
  return beatRole.replace(/_/g, ' ')
}

function BeatNumberPill({
  beatNumber,
  size = 'default',
}: {
  beatNumber: number
  size?: 'compact' | 'default'
}) {
  const sizeClass =
    size === 'compact'
      ? 'text-[8px] px-1 py-0.5'
      : 'text-[10px] px-1.5 py-0.5'
  return (
    <span
      className={`shrink-0 rounded-full bg-slate-700/50 text-slate-300 border border-slate-600/40 font-medium tabular-nums ${sizeClass}`}
    >
      Shot {beatNumber}
    </span>
  )
}

export function SceneImageFrame({
  sceneIdx,
  sceneNumber,
  imageUrl,
  isPlaceholder = false,
  isSelected = false,
  onSelect,
  isGenerating = false,
  onGenerate,
  onDirect,
  onDirector,
  onUpload,
  onEdit,
  onDelete,
  onAddToReferenceLibrary,
  compact = false,
  showBorder = true,
  label = 'Scene Reference',
  imageTier,
  beatRole,
  beatNumber,
  imagePrompt,
  showControls = true,
  controlsVariant = 'compact',
  alwaysShowControls = false,
  promptLineClamp,
  expandable = false,
  containMedia = false,
  generateLabel,
  generateTitle,
  directTitle,
  directorTitle,
  editTitle,
  uploadTitle,
  uploadAccept = 'image/*',
  useExpressGenerateIcon = false,
  imageError,
  promptChanged = false,
  generateBlockedReason,
  imageVersions,
  imageVersionId,
  onRestoreVersion,
  className,
}: SceneImageFrameProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isHovering, setIsHovering] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const roleLabel = formatBeatRoleLabel(beatRole)
  const promptPreview = imagePrompt?.trim()
  const policyError = isStillPolicyImageError(imageError)
  const contentPolicyError = isImageContentPolicyError(imageError)
  const evaluatedImageError = imageError
    ? evaluateGenerationError({ mediaType: 'still', rawError: imageError })
    : null
  const useOverlayControls =
    compact ||
    alwaysShowControls ||
    (showControls && controlsVariant === 'comfortable')
  const promptClampClass =
    promptLineClamp === 4
      ? 'line-clamp-4'
      : promptLineClamp === 3
        ? 'line-clamp-3'
        : 'line-clamp-2'

  const hasImage = isDisplayableImageUrl(imageUrl)
  const isDeferred = isDeferredImageUrl(imageUrl)

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const expectsVideo = uploadAccept.includes('video')
      if (expectsVideo) {
        if (!file.type.startsWith('video/')) {
          toast.error('Please select a video file')
          return
        }
      } else if (!file.type.startsWith('image/')) {
        toast.error('Please select an image file')
        return
      }
      onUpload(file)
    }
    e.target.value = ''
  }

  const triggerUpload = () => {
    fileInputRef.current?.click()
  }

  const handleDownload = async () => {
    if (!imageUrl) return
    try {
      const saved = await saveImageFile({
        url: imageUrl,
        sceneNumber,
        beatNumber,
        label: label || 'still',
      })
      if (saved) toast.success('Image saved')
    } catch (error) {
      console.error('[SceneImageFrame] Download failed:', error)
      toast.error('Failed to download image')
    }
  }

  useEffect(() => {
    if (!expandable) return
    const onChange = () => setIsFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [expandable])

  const toggleFullscreen = () => {
    const stage = stageRef.current
    if (!stage) return
    if (document.fullscreenElement === stage) {
      void document.exitFullscreen()
      return
    }
    void stage.requestFullscreen()
  }

  return (
    <div
      className={`group relative overflow-hidden rounded-lg ${
        showBorder ? 'border border-slate-700/50' : ''
      } ${compact || className?.includes('w-full') ? 'w-full' : ''} ${
        isSelected ? 'ring-2 ring-sf-primary border-sf-primary/60' : ''
      } ${onSelect ? 'cursor-pointer' : ''} ${className ?? ''}`}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onClick={(e) => {
        if (!onSelect) return
        e.stopPropagation()
        onSelect()
      }}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={(e) => {
        if (!onSelect) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          onSelect()
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={uploadAccept}
        className="hidden"
        onChange={handleFileSelect}
      />

      <div
        ref={stageRef}
        className={`relative bg-black ${
          expandable || containMedia
            ? `mx-auto aspect-video ${
                isFullscreen ? 'h-screen w-screen max-h-none max-w-none' : 'w-[80%] max-h-[42vh]'
              }`
            : 'aspect-video bg-slate-800/50'
        }`}
      >
        {isDeferred ? (
          <DeferredImageSkeleton className="w-full h-full" label={`Loading ${label}`} />
        ) : hasImage ? (
          <>
            <img
              key={imageUrl}
              src={imageUrl!}
              alt={`Scene ${sceneNumber} reference`}
              loading={compact ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${expandable || containMedia ? 'object-contain' : 'object-cover'}`}
            />

            {expandable && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleFullscreen()
                    }}
                    className={`absolute bottom-2 right-2 z-20 p-1.5 rounded-md bg-black/50 text-white transition-opacity hover:bg-black/70 ${
                      alwaysShowControls || isFullscreen
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                    }`}
                    aria-label={isFullscreen ? 'Exit fullscreen' : 'View fullscreen'}
                  >
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  {isFullscreen ? 'Exit fullscreen' : 'View fullscreen'}
                </TooltipContent>
              </Tooltip>
            )}

            {compact && beatNumber != null && (
              <div className="absolute top-1 left-1 z-10">
                <BeatNumberPill beatNumber={beatNumber} size="compact" />
              </div>
            )}

            <div className="absolute top-1 right-1 z-10">
              {promptChanged ? (
                <span
                  className="text-[9px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded-full flex items-center gap-0.5 backdrop-blur-sm"
                  title="Action needed: Shot prompt or direction changed after this frame was generated — run Stills Agent or click Regenerate Still to update it."
                >
                  <AlertTriangle className="w-2.5 h-2.5" />
                  Prompt changed
                </span>
              ) : isPlaceholder ? (
                <span
                  className="text-[9px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded-full flex items-center gap-0.5 backdrop-blur-sm"
                  title="Action needed: Placeholder frame — run Stills Agent or click Generate Still to create this shot frame."
                >
                  <AlertTriangle className="w-2.5 h-2.5" />
                  Placeholder
                </span>
              ) : imageTier === 'final' ? (
                <span className="text-[9px] px-1.5 py-0.5 bg-emerald-500/25 text-emerald-300 rounded-full backdrop-blur-sm">
                  Final
                </span>
              ) : imageTier === 'draft' ? (
                <span className="text-[9px] px-1.5 py-0.5 bg-gray-500/25 text-gray-300 rounded-full backdrop-blur-sm">
                  Draft
                </span>
              ) : (
                <span className="text-[9px] px-1.5 py-0.5 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center gap-0.5 backdrop-blur-sm">
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  Ready
                </span>
              )}
            </div>

            {isPlaceholder && !compact && (
              <div className="absolute bottom-0 left-0 right-0 bg-amber-950/80 px-2 py-1">
                <p className="text-[9px] text-amber-200/90 leading-tight">
                  Using anchor frame — generate a dedicated cut
                </p>
              </div>
            )}

            {showControls && useOverlayControls ? (
              <CompactActionBar
                hasImage
                imageUrl={imageUrl}
                isGenerating={isGenerating}
                onGenerate={onGenerate}
                onDirect={onDirect}
                onDirector={onDirector}
                onUpload={triggerUpload}
                onDownload={handleDownload}
                onEdit={onEdit}
                onDelete={onDelete}
                onAddToReferenceLibrary={onAddToReferenceLibrary}
                sceneNumber={sceneNumber}
                alwaysVisible={alwaysShowControls}
                controlsVariant={controlsVariant}
                generateBlockedReason={generateBlockedReason}
                generateTitle={generateTitle}
                directTitle={directTitle}
                directorTitle={directorTitle}
                editTitle={editTitle}
                uploadTitle={uploadTitle}
              />
            ) : showControls && !useOverlayControls ? (
              <AnimatePresence>
                {isHovering && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="absolute inset-0 bg-black/50 flex items-center justify-center gap-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        onGenerate()
                      }}
                      disabled={isGenerating || !!generateBlockedReason}
                      className="p-3 bg-indigo-600/80 hover:bg-indigo-600 rounded-full transition-colors disabled:opacity-50"
                      title={generateBlockedReason || generateTitle || 'Generate new image'}
                    >
                      {isGenerating ? (
                        <Loader2 className="w-5 h-5 text-white animate-spin" />
                      ) : (
                        <RefreshCw className="w-5 h-5 text-white" />
                      )}
                    </button>

                    {onDirect && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onDirect()
                        }}
                        disabled={isGenerating || !!generateBlockedReason}
                        className="p-3 bg-amber-600/80 hover:bg-amber-600 rounded-full transition-colors disabled:opacity-50"
                        title={generateBlockedReason || directTitle || 'Direct Frame'}
                      >
                        <SlidersHorizontal className="w-5 h-5 text-white" />
                      </button>
                    )}

                    {onDirector && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onDirector()
                        }}
                        disabled={isGenerating || !!generateBlockedReason}
                        className="p-3 bg-teal-600/80 hover:bg-teal-600 rounded-full transition-colors disabled:opacity-50"
                        title={generateBlockedReason || directorTitle || 'Director'}
                      >
                        <Clapperboard className="w-5 h-5 text-white" />
                      </button>
                    )}

                    {onEdit && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onEdit(imageUrl)
                        }}
                        className="p-3 bg-purple-600/80 hover:bg-purple-600 rounded-full transition-colors"
                        title={editTitle || 'Edit'}
                      >
                        <Wand2 className="w-5 h-5 text-white" />
                      </button>
                    )}

                    {onAddToReferenceLibrary && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onAddToReferenceLibrary(imageUrl, `Scene ${sceneNumber} Reference`, sceneNumber)
                        }}
                        className="p-3 bg-cyan-600/80 hover:bg-cyan-600 rounded-full transition-colors"
                        title="Save to Reference Library"
                      >
                        <FolderPlus className="w-5 h-5 text-white" />
                      </button>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        triggerUpload()
                      }}
                      className="p-3 bg-emerald-600/80 hover:bg-emerald-600 rounded-full transition-colors"
                      title={uploadTitle || 'Upload image'}
                    >
                      <Upload className="w-5 h-5 text-white" />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleDownload()
                      }}
                      className="p-3 bg-sky-600/80 hover:bg-sky-600 rounded-full transition-colors"
                      title="Download image"
                    >
                      <Download className="w-5 h-5 text-white" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            ) : null}

            {isGenerating && (
              <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-20">
                <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
              </div>
            )}
          </>
        ) : compact ? (
          <div className="w-full h-full flex flex-col items-center justify-center">
            {imageError ? (
              <span
                className="mb-1 rounded border border-rose-500/50 bg-rose-950/70 px-1.5 py-0.5 text-[9px] font-medium text-rose-200"
                title={imageError}
              >
                {policyError ? (contentPolicyError ? 'Policy blocked' : 'Refs declined') : 'Failed'}
              </span>
            ) : (
              <ImageIcon className="w-8 h-8 text-indigo-400/40 mb-1" />
            )}
            {showControls && (
              <CompactActionBar
                hasImage={false}
                isGenerating={isGenerating}
                onGenerate={onGenerate}
                onDirect={onDirect}
                onDirector={onDirector}
                onUpload={triggerUpload}
                onDelete={onDelete}
                sceneNumber={sceneNumber}
                alwaysVisible
                controlsVariant={controlsVariant}
                generateBlockedReason={generateBlockedReason}
                generateTitle={generateTitle}
                directTitle={directTitle}
                directorTitle={directorTitle}
                editTitle={editTitle}
                uploadTitle={uploadTitle}
              />
            )}
          </div>
        ) : showControls ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-4">
            <div className="relative mb-3">
              <div className="absolute -inset-2 border-2 border-dashed border-indigo-500/30 rounded-lg" />
              <ImageIcon className="w-12 h-12 text-indigo-400/50" />
            </div>
            <p className="text-sm text-gray-400 text-center mb-2">
              {imageError
                ? policyError
                  ? contentPolicyError
                    ? 'Content policy blocked this still'
                    : 'References were declined'
                  : evaluatedImageError?.title || 'Still generation failed'
                : 'No still shot yet'}
            </p>
            {imageError && (
              <p className="text-xs text-rose-300 text-center mb-3 max-w-xs" title={imageError}>
                {policyError
                  ? imageError
                  : evaluatedImageError?.explanation || imageError}
              </p>
            )}
            <p className="text-xs text-gray-500 text-center mb-3 max-w-xs">
              {generateBlockedReason ||
                (policyError
                  ? contentPolicyError
                    ? 'Open Shot Director to rewrite for Safety, or switch Frames to Creative'
                    : 'Open Shot Director to rewrite the prompt, or switch Frames to Creative'
                  : imageError
                    ? evaluatedImageError?.suggestion || 'Click Rerun to try again, or report to Support.'
                    : 'Generate a still, open Shot Director, or upload an image')}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                onClick={(e) => {
                  e.stopPropagation()
                  onGenerate()
                }}
                disabled={isGenerating || !!generateBlockedReason}
                title={generateBlockedReason || generateTitle || 'Generate Still'}
                className="bg-indigo-600 hover:bg-indigo-700"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1" />
                ) : useExpressGenerateIcon ? (
                  <Zap className="w-4 h-4 mr-1" />
                ) : imageError ? (
                  <RefreshCw className="w-4 h-4 mr-1" />
                ) : (
                  <Sparkles className="w-4 h-4 mr-1" />
                )}
                {generateLabel ?? (imageError ? 'Rerun' : 'Generate Still')}
              </Button>
              {onDirector && (
                <Button
                  variant={policyError ? 'default' : 'outline'}
                  onClick={(e) => {
                    e.stopPropagation()
                    onDirector()
                  }}
                  disabled={isGenerating || !!generateBlockedReason}
                  title={directorTitle || 'Shot Direction'}
                  className={
                    policyError
                      ? 'bg-teal-600 hover:bg-teal-700'
                      : 'border-teal-600/60 text-teal-200 hover:bg-teal-950/50'
                  }
                >
                  <Clapperboard className="w-4 h-4 mr-1" />
                  {directorTitle || 'Shot Director'}
                </Button>
              )}
              {imageError && evaluatedImageError?.canReportToSupport && (
                <Button
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation()
                    openSupportErrorReport({
                      mediaType: 'still',
                      rawError: imageError,
                      technicalDetails: imageError,
                      title: evaluatedImageError.title,
                      explanation: evaluatedImageError.explanation,
                      recommendedAction: evaluatedImageError.primaryCta.label,
                      prompt: promptPreview,
                      context: {
                        sceneNumber,
                        shotNumber: beatNumber,
                        shotLabel: label,
                      },
                    })
                  }}
                  className="border-cyan-500/40 text-cyan-200 hover:bg-cyan-950/40"
                >
                  <LifeBuoy className="w-4 h-4 mr-1" />
                  Report to Support
                </Button>
              )}
              <Button
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation()
                  triggerUpload()
                }}
                className="border-slate-600 hover:bg-slate-700"
              >
                <Upload className="w-4 h-4 mr-1" />
                Upload
              </Button>
            </div>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4">
            <ImageIcon className="w-12 h-12 text-indigo-400/50" />
            <p className="text-sm text-gray-400 text-center mt-2">No frame image</p>
          </div>
        )}
      </div>

      {label && compact && (
        <div className="px-1.5 py-1 bg-slate-800/50 border-t border-slate-700/50">
          <div className="flex items-center gap-1 min-w-0">
            {beatNumber != null && <BeatNumberPill beatNumber={beatNumber} size="compact" />}
            {roleLabel && (
              <span
                className={`shrink-0 text-[8px] px-1 py-0.5 rounded ${
                  beatRole === 'title_reveal'
                    ? 'bg-violet-500/20 text-violet-300'
                    : 'bg-slate-600/40 text-slate-300'
                }`}
              >
                {roleLabel}
              </span>
            )}
            <p className="text-[9px] font-medium text-slate-400 truncate" title={label}>
              {label}
            </p>
          </div>
          {promptPreview && (
            <p
              className={`text-[8px] text-slate-500 ${promptClampClass} italic mt-0.5 cursor-help`}
              title={promptPreview}
              onClick={(e) => {
                e.stopPropagation()
                void navigator.clipboard.writeText(promptPreview).then(() => {
                  toast.success('Prompt copied')
                })
              }}
            >
              Prompt: {promptPreview}
            </p>
          )}
        </div>
      )}

      {label && !compact && (
        <div className="px-3 py-2 bg-slate-800/50 border-t border-slate-700/50">
          <div className="flex items-center gap-2 min-w-0">
            {roleLabel && (
              <span
                className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded ${
                  beatRole === 'title_reveal'
                    ? 'bg-violet-500/20 text-violet-300'
                    : 'bg-slate-600/40 text-slate-300'
                }`}
              >
                {roleLabel}
              </span>
            )}
            <span className="text-xs font-medium text-slate-400 truncate">{label}</span>
            <span className="text-xs text-slate-500 ml-auto shrink-0">Scene {sceneNumber}</span>
          </div>
          {promptPreview && (
            <p
              className={`text-[11px] text-slate-500 ${promptClampClass} italic mt-1.5 cursor-help`}
              title={promptPreview}
              onClick={(e) => {
                e.stopPropagation()
                void navigator.clipboard.writeText(promptPreview).then(() => {
                  toast.success('Prompt copied')
                })
              }}
            >
              {promptPreview}
            </p>
          )}
        </div>
      )}

      {imageVersions && imageVersions.length > 1 && onRestoreVersion && !compact && (
        <div
          className="flex gap-1 overflow-x-auto px-1.5 py-1 bg-slate-900/80 border-t border-slate-700/50"
          onClick={(e) => e.stopPropagation()}
        >
          {imageVersions.map((version, index) => {
            const isCurrent = version.id === imageVersionId || version.url === imageUrl
            return (
              <button
                key={version.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  if (!isCurrent) onRestoreVersion(version.id)
                }}
                className={`relative h-8 w-12 shrink-0 overflow-hidden rounded border ${
                  isCurrent
                    ? 'border-cyan-400 ring-1 ring-cyan-400/60'
                    : 'border-slate-600 hover:border-slate-400'
                }`}
                title={`Restore version ${index + 1}`}
              >
                <img src={version.url} alt="" className="h-full w-full object-cover" />
                <span className="absolute bottom-0 right-0 bg-black/70 px-0.5 text-[8px] text-white">
                  v{index + 1}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {imageVersions && imageVersions.length > 1 && compact && (
        <span className="absolute bottom-1 left-1 z-10 rounded bg-black/70 px-1 text-[8px] text-cyan-200">
          v{imageVersions.length}
        </span>
      )}

    </div>
  )
}

export default SceneImageFrame

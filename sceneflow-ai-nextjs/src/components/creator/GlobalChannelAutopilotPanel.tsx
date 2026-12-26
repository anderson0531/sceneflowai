'use client'

import React, { useCallback, useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import {
  CheckCircle2,
  Globe2,
  Image as ImageIcon,
  Languages,
  Loader2,
  Sparkles,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  computeGlobalAutopilotMatrix,
  GLOBAL_AUTOPILOT_LANGUAGES,
} from '@/lib/creator/shortsAndAutopilot'
import { loadLocalBrandKit } from '@/lib/creator/brandKit'
import { renderEditorialThumbnailCanvas } from './PackagingLabPanel'
import type { YoutubePublishBundle } from '@/types/publishingAssets'

export interface GlobalChannelAutopilotPanelProps {
  projectId: string
  projectTitle?: string
  sourceTitle: string
  sourceDescription: string
  sourceThumbnailHeadline?: string
  sourceBasePhotoUrl?: string
  sourceTags?: string[]
  youtubeByLanguage: Record<string, YoutubePublishBundle | undefined>
  availableStreamLanguages: string[]
  renderedStreamLanguages: string[]
  audioDubLanguages: string[]
  lipSyncedLanguages: string[]
  onSaveLocalizedBundles: (
    updates: Record<string, Partial<YoutubePublishBundle>>
  ) => Promise<void> | void
}

export function GlobalChannelAutopilotPanel({
  projectId,
  projectTitle = '',
  sourceTitle,
  sourceDescription,
  sourceThumbnailHeadline = '',
  sourceBasePhotoUrl = '',
  sourceTags = [],
  youtubeByLanguage,
  availableStreamLanguages,
  renderedStreamLanguages,
  audioDubLanguages,
  lipSyncedLanguages,
  onSaveLocalizedBundles,
}: GlobalChannelAutopilotPanelProps) {
  const brandKit = useMemo(() => loadLocalBrandKit(), [])
  const [selectedLangs, setSelectedLangs] = useState<string[]>(
    brandKit.defaultGlobalLanguages?.length > 0
      ? brandKit.defaultGlobalLanguages
      : ['es', 'pt', 'fr', 'de', 'ja']
  )
  const [runningBatch, setRunningBatch] = useState(false)
  const [renderingThumbs, setRenderingThumbs] = useState(false)

  const matrix = useMemo(
    () =>
      computeGlobalAutopilotMatrix({
        targetLanguages: selectedLangs,
        youtubeByLanguage,
        availableStreamLanguages,
        renderedStreamLanguages,
        audioDubLanguages,
        lipSyncedLanguages,
      }),
    [
      selectedLangs,
      youtubeByLanguage,
      availableStreamLanguages,
      renderedStreamLanguages,
      audioDubLanguages,
      lipSyncedLanguages,
    ]
  )

  const toggleLang = (code: string) => {
    setSelectedLangs((prev) =>
      prev.includes(code) ? prev.filter((l) => l !== code) : [...prev, code]
    )
  }

  const handleBatchLocalize = useCallback(async () => {
    if (selectedLangs.length === 0) {
      toast.error('Select at least one target language')
      return
    }
    setRunningBatch(true)
    try {
      const res = await fetch('/api/creator/global-autopilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sourceTitle: sourceTitle || projectTitle || 'Untitled Episode',
          sourceDescription: sourceDescription || '',
          sourceThumbnailHeadline: sourceThumbnailHeadline || '',
          sourceTags,
          targetLanguages: selectedLangs,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !Array.isArray(data?.bundles)) {
        throw new Error(data?.error || 'Global localization failed')
      }

      const patchMap: Record<string, Partial<YoutubePublishBundle>> = {}
      for (const b of data.bundles as Array<{
        language: string
        title: string
        description: string
        thumbnailHeadline: string
        tags: string[]
      }>) {
        patchMap[b.language] = {
          language: b.language,
          title: b.title,
          description: b.description,
          thumbnailPrompt: b.thumbnailHeadline,
          tags: b.tags,
          status: 'ready',
        }
      }

      await onSaveLocalizedBundles(patchMap)
      toast.success(
        `Localized Titles, Descriptions, Chapters, Tags & Native Thumbnail Headlines for ${data.bundles.length} language(s)!`
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Batch localization failed')
    } finally {
      setRunningBatch(false)
    }
  }, [
    selectedLangs,
    projectId,
    sourceTitle,
    projectTitle,
    sourceDescription,
    sourceThumbnailHeadline,
    sourceTags,
    onSaveLocalizedBundles,
  ])

  /**
   * Renders crisp vector-composited native-script thumbnails for EVERY localized language
   * using the clean text-free 2K editorial photograph—so Spanish, Japanese, Hindi, Arabic,
   * Korean, etc. NEVER suffer garbled AI typography!
   */
  const handleRenderLocalizedVectorThumbnails = useCallback(async () => {
    const basePhoto = sourceBasePhotoUrl || brandKit.primaryHostPhotoUrl || ''
    if (!basePhoto) {
      toast.error(
        'Select or shoot a clean 2K Editorial Base Photograph in Packaging Lab first'
      )
      return
    }
    const readyRows = matrix.filter((r) => Boolean(r.localizedThumbnailHeadline?.trim()))
    if (readyRows.length === 0) {
      toast.error('Run "Batch-Localize Launch Pack" first to generate native thumbnail headlines')
      return
    }

    setRenderingThumbs(true)
    try {
      const canvas = document.createElement('canvas')
      const patchMap: Record<string, Partial<YoutubePublishBundle>> = {}

      for (const row of readyRows) {
        await renderEditorialThumbnailCanvas({
          canvas,
          photoUrl: basePhoto,
          headline: row.localizedThumbnailHeadline || row.localizedTitle || '',
          styleId: brandKit.packagingTypographyStyle || 'mkbhd_clean',
          placement: 'left',
          channelBadge: brandKit.channelName || '',
        })
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
        )
        if (!blob) continue
        const file = new File([blob], `localized-thumb-${row.language}-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        })
        const fd = new FormData()
        fd.append('file', file)
        fd.append('projectId', projectId || 'default')
        const upRes = await fetch('/api/upload/image', { method: 'POST', body: fd })
        const upData = await upRes.json().catch(() => ({}))
        if (upRes.ok && upData?.imageUrl) {
          patchMap[row.language] = {
            thumbnailUrl: upData.imageUrl,
            status: 'ready',
          }
        }
      }

      if (Object.keys(patchMap).length > 0) {
        await onSaveLocalizedBundles(patchMap)
        toast.success(
          `Rendered & saved ${Object.keys(patchMap).length} native-script 1280×720 editorial thumbnails!`
        )
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Localized thumbnail rendering failed')
    } finally {
      setRenderingThumbs(false)
    }
  }, [sourceBasePhotoUrl, brandKit, matrix, projectId, onSaveLocalizedBundles])

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/15 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-indigo-100">
            <strong className="text-indigo-300">Global Channel Autopilot (MrBeast Multi-Language Stack):</strong>{' '}
            Transcreate titles, chapter descriptions, tags, AND crisp native-script vector thumbnails across 10 languages—paired with your Phase 2 lip-synced Kling Avatar host dubs.
          </div>
        </div>

        {/* Language chips */}
        <div className="flex flex-wrap gap-1.5">
          {GLOBAL_AUTOPILOT_LANGUAGES.map((lang) => {
            const active = selectedLangs.includes(lang.code)
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => toggleLang(lang.code)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                  active
                    ? 'border-indigo-400 bg-indigo-500/20 text-indigo-100'
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600'
                )}
              >
                {lang.name} ({lang.native})
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            disabled={runningBatch || selectedLangs.length === 0}
            onClick={() => void handleBatchLocalize()}
            className="h-8 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs"
          >
            {runningBatch ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Languages className="mr-1.5 h-3.5 w-3.5" />
            )}
            1-Click Batch-Localize Launch Pack ({selectedLangs.length} langs)
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={renderingThumbs}
            onClick={() => void handleRenderLocalizedVectorThumbnails()}
            className="h-8 border-emerald-500/45 bg-emerald-500/15 text-emerald-200 text-xs"
          >
            {renderingThumbs ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
            )}
            Render Native-Script Vector Thumbnails
          </Button>
        </div>
      </div>

      {/* Multi-Language Readiness Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {matrix.map((row) => (
          <div
            key={row.language}
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-indigo-400" />
                <span className="text-xs font-semibold text-white">{row.languageName}</span>
              </div>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-cyan-300 tabular-nums">
                {row.readinessPct}% Ready
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {[
                { ok: row.hasAudioDub, label: 'Dub Audio' },
                { ok: row.hasLipSyncedHost, label: 'Host Lip-Sync' },
                { ok: row.hasRenderedStream, label: 'Master MP4' },
                { ok: row.hasLocalizedMetadata, label: 'SEO Meta' },
                { ok: row.hasLocalizedThumbnail, label: 'Native Thumb' },
              ].map((b) => (
                <span
                  key={b.label}
                  className={cn(
                    'inline-flex items-center gap-1 rounded px-1.5 py-0.5 border',
                    b.ok
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700/80 bg-slate-950/60 text-slate-500'
                  )}
                >
                  {b.ok ? <CheckCircle2 className="h-2.5 w-2.5" /> : <Sparkles className="h-2.5 w-2.5 opacity-40" />}
                  {b.label}
                </span>
              ))}
            </div>

            {row.localizedTitle && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2 flex items-center gap-2.5">
                {row.thumbnailUrl && (
                  <img
                    src={row.thumbnailUrl}
                    alt={row.languageName}
                    className="h-11 w-20 shrink-0 rounded object-cover border border-slate-700"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-white truncate">
                    {row.localizedTitle}
                  </div>
                  {row.localizedThumbnailHeadline && (
                    <div className="text-[10px] text-amber-300 truncate">
                      Thumb Text: &ldquo;{row.localizedThumbnailHeadline}&rdquo;
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

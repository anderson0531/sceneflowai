'use client'

import React, { useCallback, useState } from 'react'
import { Button } from '@/components/ui/Button'
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Copy,
  Loader2,
  Palette,
  Sparkles,
  Volume2,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  mergeBrandKitIntoMetadata,
  readBrandKitFromMetadata,
  saveLocalBrandKit,
  type CreatorBrandKit,
} from '@/lib/creator/brandKit'
import {
  DEFAULT_THREE_CAM_PACK,
  VIRTUAL_CAMERA_ANGLES,
  type VirtualCameraAngleId,
} from '@/lib/creator/multiCamVirtualStudio'
import { PACKAGING_TYPOGRAPHY_STYLES, type PackagingTypographyStyleId } from '@/lib/creator/packagingLab'
import { KINETIC_CAPTION_PRESETS, type KineticCaptionStyleId } from '@/lib/creator/kineticCaptionsEngine'
import type { MixerLoudnessTarget } from '@/components/vision/scene-production/types'

export interface CreatorBrandKitPanelProps {
  projectId: string
  projectTitle?: string
  metadata: Record<string, unknown>
  language?: string
  scenesForShowNotes: Array<{
    sceneIndex: number
    heading?: string
    startSec: number
    durationSec: number
    summaryText: string
  }>
  onSaveMetadata: (metadata: Record<string, unknown>) => Promise<void>
}

interface GeneratedShowNotesPack {
  chapters?: Array<{ timestamp: string; title: string }>
  youtubeDescription?: string
  showNotesMarkdown?: string
  linkedinPost?: string
  xThread?: string[]
  newsletterDraft?: string
}

export function CreatorBrandKitPanel({
  projectId,
  projectTitle = '',
  metadata,
  language = 'en',
  scenesForShowNotes,
  onSaveMetadata,
}: CreatorBrandKitPanelProps) {
  const [kit, setKit] = useState<CreatorBrandKit>(() => readBrandKitFromMetadata(metadata))
  const [saving, setSaving] = useState(false)
  const [shootingAngles, setShootingAngles] = useState(false)
  const [generatingNotes, setGeneratingNotes] = useState(false)
  const [notesPack, setNotesPack] = useState<GeneratedShowNotesPack | null>(null)

  const updateKit = <K extends keyof CreatorBrandKit>(key: K, value: CreatorBrandKit[K]) => {
    setKit((prev) => ({ ...prev, [key]: value }))
  }

  const handleSaveBrandKit = useCallback(async () => {
    setSaving(true)
    try {
      saveLocalBrandKit(kit)
      const nextMetadata = mergeBrandKitIntoMetadata(metadata, kit)
      await onSaveMetadata(nextMetadata)
      toast.success('Creator Brand Kit saved to Show & inherited automatically by new episodes!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save Brand Kit')
    } finally {
      setSaving(false)
    }
  }, [kit, metadata, onSaveMetadata])

  const handleShootThreeAnglePack = useCallback(async () => {
    if (!kit.primaryHostPhotoUrl) {
      toast.error('Upload a Primary 2K Host Photo in Packaging Lab or 2K Host Studio first')
      return
    }
    setShootingAngles(true)
    try {
      const res = await fetch('/api/vision/compose-host-plate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostPhotoUrl: kit.primaryHostPhotoUrl,
          studioLocationUrl: kit.defaultStudioLocationUrl,
          studioLocationName: kit.defaultStudioLocationName,
          generateAnglePack: true,
          angles: DEFAULT_THREE_CAM_PACK,
          projectId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.anglePlates) {
        throw new Error(data?.error || 'Failed to shoot 3-Angle Virtual Studio Pack')
      }
      const nextKit: CreatorBrandKit = {
        ...kit,
        virtualCameraPlates: {
          ...kit.virtualCameraPlates,
          ...(data.anglePlates as Partial<Record<VirtualCameraAngleId, string>>),
        },
      }
      setKit(nextKit)
      saveLocalBrandKit(nextKit)
      await onSaveMetadata(mergeBrandKitIntoMetadata(metadata, nextKit))
      toast.success('3-Angle Virtual Studio Pack locked into your Show Brand Kit!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to shoot 3-Angle Pack')
    } finally {
      setShootingAngles(false)
    }
  }, [kit, projectId, metadata, onSaveMetadata])

  const handleGenerateShowNotes = useCallback(async () => {
    setGeneratingNotes(true)
    try {
      const res = await fetch('/api/creator/show-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          projectTitle: projectTitle || kit.showTitle || 'Untitled Episode',
          channelName: kit.channelName,
          hostName: kit.hostDisplayName,
          nicheTone: kit.nicheTone,
          descriptionFooter: kit.defaultDescriptionFooter,
          language,
          scenes: scenesForShowNotes,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.pack) {
        throw new Error(data?.error || 'Failed to generate show notes')
      }
      setNotesPack(data.pack)
      toast.success('Generated YouTube Chapters, Show Notes, LinkedIn, X Thread & Newsletter!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Show notes generation failed')
    } finally {
      setGeneratingNotes(false)
    }
  }, [projectId, projectTitle, kit, language, scenesForShowNotes])

  const copyText = (label: string, text?: string) => {
    if (!text) return
    void navigator.clipboard.writeText(text)
    toast.success(`${label} copied to clipboard`)
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* LEFT: Persistent Show Brand Kit */}
      <div className="lg:col-span-6 space-y-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
              <Palette className="h-4 w-4 text-amber-400" />
              Show Brand Kit (&ldquo;Episode 2 Takes 10 Minutes&rdquo;)
            </span>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSaveBrandKit()}
              className="h-7 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px]"
            >
              {saving ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-1 h-3 w-3" />
              )}
              Save Brand Kit
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={kit.channelName}
              onChange={(e) => updateKit('channelName', e.target.value)}
              placeholder="Channel / Brand Name"
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={kit.showTitle}
              onChange={(e) => updateKit('showTitle', e.target.value)}
              placeholder="Show / Series Title"
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={kit.hostDisplayName}
              onChange={(e) => updateKit('hostDisplayName', e.target.value)}
              placeholder="Host Name (Lower-Third)"
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
            <input
              type="text"
              value={kit.hostRoleTitle}
              onChange={(e) => updateKit('hostRoleTitle', e.target.value)}
              placeholder="Host Title / Role"
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          </div>

          <textarea
            rows={2}
            value={kit.nicheTone}
            onChange={(e) => updateKit('nicheTone', e.target.value)}
            placeholder="Editorial voice & tone for titles, chapters, and newsletters..."
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-[10px] uppercase text-slate-400">Thumbnail Font</label>
              <select
                value={kit.packagingTypographyStyle}
                onChange={(e) =>
                  updateKit('packagingTypographyStyle', e.target.value as PackagingTypographyStyleId)
                }
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
              >
                {Object.values(PACKAGING_TYPOGRAPHY_STYLES).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase text-slate-400">Caption Preset</label>
              <select
                value={kit.kineticCaptionStyle}
                onChange={(e) =>
                  updateKit('kineticCaptionStyle', e.target.value as KineticCaptionStyleId)
                }
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
              >
                {Object.values(KINETIC_CAPTION_PRESETS).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase text-slate-400">Loudness Target</label>
              <select
                value={kit.loudnessTarget}
                onChange={(e) =>
                  updateKit('loudnessTarget', e.target.value as MixerLoudnessTarget)
                }
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-100"
              >
                <option value="web-14lufs">-14 LUFS (YouTube)</option>
                <option value="podcast-16lufs">-16 LUFS (Podcast)</option>
                <option value="broadcast-24lkfs">-24 LKFS (Cinema)</option>
                <option value="off">Off</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-xs text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              Auto Sidechain Music Ducking Under Speech
            </span>
            <input
              type="checkbox"
              checked={kit.autoDuckMusic}
              onChange={(e) => updateKit('autoDuckMusic', e.target.checked)}
              className="accent-emerald-400"
            />
          </label>

          <textarea
            rows={2}
            value={kit.defaultDescriptionFooter}
            onChange={(e) => updateKit('defaultDescriptionFooter', e.target.value)}
            placeholder="Default YouTube description footer / links / sponsor CTA appended automatically..."
            className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          />

          {/* Locked 3-Angle Multi-Cam Studio Pack */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
                <Camera className="h-3.5 w-3.5" />
                Locked 3-Angle Virtual Studio Pack
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={shootingAngles}
                onClick={() => void handleShootThreeAnglePack()}
                className="h-6 border-cyan-500/40 bg-cyan-500/10 text-[10px] text-cyan-200"
              >
                {shootingAngles ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="mr-1 h-3 w-3" />
                )}
                Shoot / Refresh 3 Angles (2K)
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DEFAULT_THREE_CAM_PACK.map((angleId) => {
                const url = kit.virtualCameraPlates?.[angleId]
                const spec = VIRTUAL_CAMERA_ANGLES[angleId]
                return (
                  <div
                    key={angleId}
                    className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950"
                  >
                    {url ? (
                      <img
                        src={url}
                        alt={spec.camLabel}
                        className="aspect-video w-full object-cover"
                      />
                    ) : (
                      <div className="aspect-video flex items-center justify-center text-[10px] text-slate-600">
                        Not shot
                      </div>
                    )}
                    <div className="px-1.5 py-1 text-[9px] text-slate-300 truncate">
                      {spec.shortLabel}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: 1-Click Show Automation Marketing Pack */}
      <div className="lg:col-span-6 space-y-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
              <BookOpen className="h-4 w-4 text-cyan-400" />
              1-Click Episode Release Pack (Chapters · Show Notes · Social · Newsletter)
            </span>
            <Button
              type="button"
              size="sm"
              disabled={generatingNotes}
              onClick={() => void handleGenerateShowNotes()}
              className="h-7 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
            >
              {generatingNotes ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="mr-1 h-3 w-3" />
              )}
              Generate Release Pack
            </Button>
          </div>

          {!notesPack ? (
            <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center text-xs text-slate-400">
              Generate timestamped YouTube chapters, podcast show notes, a LinkedIn post, an X/Twitter thread, and an email newsletter draft matched to your Show Brand Kit tone.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[470px] overflow-y-auto pr-1 text-xs">
              {notesPack.youtubeDescription && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">
                      YouTube Description &amp; Chapters
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('YouTube Description', notesPack.youtubeDescription)}
                      className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-[11px] text-slate-300">
                    {notesPack.youtubeDescription}
                  </pre>
                </div>
              )}

              {notesPack.linkedinPost && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-cyan-300">LinkedIn Post</span>
                    <button
                      type="button"
                      onClick={() => copyText('LinkedIn Post', notesPack.linkedinPost)}
                      className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-[11px] text-slate-300">
                    {notesPack.linkedinPost}
                  </p>
                </div>
              )}

              {Array.isArray(notesPack.xThread) && notesPack.xThread.length > 0 && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-indigo-300">
                      X / Twitter Thread ({notesPack.xThread.length} posts)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('X Thread', notesPack.xThread?.join('\n\n'))}
                      className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white"
                    >
                      <Copy className="h-3 w-3" /> Copy All
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {notesPack.xThread.map((t, i) => (
                      <div key={i} className="rounded bg-slate-900/80 px-2 py-1 text-[11px] text-slate-300">
                        {i + 1}/ {t}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {notesPack.newsletterDraft && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-300">Newsletter Draft</span>
                    <button
                      type="button"
                      onClick={() => copyText('Newsletter Draft', notesPack.newsletterDraft)}
                      className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap text-[11px] text-slate-300">
                    {notesPack.newsletterDraft}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

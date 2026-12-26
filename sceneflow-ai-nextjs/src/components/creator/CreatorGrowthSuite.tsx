'use client'

import React, { useMemo, useState } from 'react'
import { Globe2, Palette, Smartphone, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PackagingLabPanel } from './PackagingLabPanel'
import { ShortsRepurposerPanel, type ShortsSourceScene } from './ShortsRepurposerPanel'
import { GlobalChannelAutopilotPanel } from './GlobalChannelAutopilotPanel'
import { CreatorBrandKitPanel } from './CreatorBrandKitPanel'
import {
  getPublishingState,
  upsertYoutubeBundle,
  upsertYoutubeBundles,
} from '@/lib/publish/publishingState'
import type { ProjectStream } from '@/lib/streams/projectStreams'
import type { SceneProductionData } from '@/components/vision/scene-production/types'
import type { YoutubePublishBundle } from '@/types/publishingAssets'

export interface CreatorGrowthSuiteProps {
  projectId: string
  projectTitle?: string
  metadata: unknown
  script?: unknown
  streams: ProjectStream[]
  sceneProductionState?: Record<string, SceneProductionData>
  onSaveMetadata: (metadata: Record<string, unknown>) => Promise<void>
  initialSubTab?: 'packaging' | 'shorts' | 'global' | 'brand'
}

export function CreatorGrowthSuite({
  projectId,
  projectTitle = '',
  metadata,
  script,
  streams,
  sceneProductionState = {},
  onSaveMetadata,
  initialSubTab = 'packaging',
}: CreatorGrowthSuiteProps) {
  const [subTab, setSubTab] = useState<'packaging' | 'shorts' | 'global' | 'brand'>(initialSubTab)
  const [editorialBasePhotoUrl, setEditorialBasePhotoUrl] = useState<string>('')

  const metaObj = useMemo(
    () => (metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>) : {}),
    [metadata]
  )
  const visionPhase = useMemo(
    () =>
      metaObj.visionPhase && typeof metaObj.visionPhase === 'object'
        ? (metaObj.visionPhase as Record<string, unknown>)
        : {},
    [metaObj]
  )

  const publishingState = useMemo(() => getPublishingState(metadata), [metadata])

  // Extract raw scenes from script or metadata
  const rawScenes = useMemo<Array<Record<string, any>>>(() => {
    const s = script as { script?: { scenes?: unknown }; scenes?: unknown } | undefined
    if (Array.isArray(s?.script?.scenes)) return s.script.scenes as Array<Record<string, any>>
    if (Array.isArray(s?.scenes)) return s.scenes as Array<Record<string, any>>
    const vpScript = visionPhase.script as { script?: { scenes?: unknown }; scenes?: unknown } | undefined
    if (Array.isArray(vpScript?.script?.scenes)) {
      return vpScript.script.scenes as Array<Record<string, any>>
    }
    if (Array.isArray(vpScript?.scenes)) return vpScript.scenes as Array<Record<string, any>>
    return []
  }, [script, visionPhase])

  // Extract host portraits & continuity locations
  const hostPortraitCandidates = useMemo(() => {
    const chars = (visionPhase.characters as Array<Record<string, any>> | undefined) || []
    return chars
      .filter((c) => typeof c?.referenceImage === 'string' && c.referenceImage)
      .map((c) => ({ name: String(c.name || 'Host'), imageUrl: String(c.referenceImage) }))
  }, [visionPhase])

  const studioLocationCandidates = useMemo(() => {
    const refs = (visionPhase.references as Record<string, any> | undefined) || {}
    const locs = (refs.locationReferences || visionPhase.locationReferences || []) as Array<
      Record<string, any>
    >
    return locs
      .filter((l) => typeof l?.imageUrl === 'string' && l.imageUrl)
      .map((l) => ({
        name: String(l.locationDisplay || l.location || 'Studio Set'),
        imageUrl: String(l.imageUrl),
      }))
  }, [visionPhase])

  // Build scene summaries for Shorts Repurposer & Show Notes
  const { shortsScenes, showNotesScenes, openingHookScript, episodeSynopsis } = useMemo(() => {
    let cursor = 0
    const sList: ShortsSourceScene[] = []
    const nList: Array<{
      sceneIndex: number
      heading?: string
      startSec: number
      durationSec: number
      summaryText: string
    }> = []

    rawScenes.forEach((sc, idx) => {
      const sceneId = String(sc.id || sc.sceneId || `scene-${idx + 1}`)
      const prod = sceneProductionState[sceneId]
      const segs = prod?.segments || []
      const durationSec = Math.max(
        10,
        Math.round(
          segs.reduce((sum, seg) => {
            const d =
              typeof seg.actualVideoDuration === 'number' && seg.actualVideoDuration > 0
                ? seg.actualVideoDuration
                : seg.endTime > seg.startTime
                  ? seg.endTime - seg.startTime
                  : 8
            return sum + d
          }, 0) || Number(sc.duration) || 35
        )
      )
      const dialogueText = Array.isArray(sc.dialogue)
        ? sc.dialogue
            .map((d: Record<string, any>) => d?.line || d?.text || '')
            .filter(Boolean)
            .join(' ')
        : ''
      const spokenText = [sc.narration, dialogueText].filter(Boolean).join(' ').trim()
      const summaryText = [spokenText, sc.action, sc.visualDescription]
        .filter(Boolean)
        .join(' ')
        .trim()

      const firstRenderedSeg = segs.find((seg) => Boolean(seg.activeAssetUrl))
      const hasScreenRec = segs.some(
        (seg) =>
          seg.takes?.some(
            (t) => t.recordingSource === 'desktop_screen' || t.recordingSource === 'desktop_pip'
          )
      )
      const hasTalking =
        Boolean(dialogueText) || segs.some((seg) => seg.captureMode === 'live_studio')

      sList.push({
        sceneId,
        sceneIndex: idx,
        heading: typeof sc.heading === 'string' ? sc.heading : `Scene ${idx + 1}`,
        durationSec,
        spokenText: spokenText || summaryText,
        renderedVideoUrl:
          (typeof sc.renderedVideoUrl === 'string' && sc.renderedVideoUrl) ||
          firstRenderedSeg?.activeAssetUrl ||
          undefined,
        hasTalkingHead: hasTalking,
        hasScreenRecording: hasScreenRec,
        musicAudioUrl: typeof sc.musicAudio === 'string' ? sc.musicAudio : undefined,
      })

      nList.push({
        sceneIndex: idx,
        heading: typeof sc.heading === 'string' ? sc.heading : `Scene ${idx + 1}`,
        startSec: cursor,
        durationSec,
        summaryText,
      })
      cursor += durationSec
    })

    return {
      shortsScenes: sList,
      showNotesScenes: nList,
      openingHookScript: sList[0]?.spokenText?.slice(0, 600) || '',
      episodeSynopsis:
        sList
          .slice(0, 3)
          .map((s) => s.spokenText)
          .join(' ')
          .slice(0, 360) || projectTitle,
    }
  }, [rawScenes, sceneProductionState, projectTitle])

  // Aggregate multi-language readiness signals for Global Autopilot
  const { availableStreamLanguages, renderedStreamLanguages, audioDubLanguages, lipSyncedLanguages } =
    useMemo(() => {
      const avail = new Set<string>()
      const rendered = new Set<string>()
      const dubs = new Set<string>()
      const lips = new Set<string>()

      for (const s of streams) {
        if (s.language) {
          avail.add(s.language.toLowerCase())
          if (s.mp4Url) rendered.add(s.language.toLowerCase())
        }
      }
      for (const sc of rawScenes) {
        if (sc.dialogueAudio && typeof sc.dialogueAudio === 'object' && !Array.isArray(sc.dialogueAudio)) {
          for (const lang of Object.keys(sc.dialogueAudio)) dubs.add(lang.toLowerCase())
        }
        if (sc.narrationAudio && typeof sc.narrationAudio === 'object') {
          for (const lang of Object.keys(sc.narrationAudio)) dubs.add(lang.toLowerCase())
        }
      }
      for (const prod of Object.values(sceneProductionState)) {
        for (const seg of prod?.segments || []) {
          if (seg.languageVersions && typeof seg.languageVersions === 'object') {
            for (const [lang, ver] of Object.entries(seg.languageVersions)) {
              if (ver?.takes?.length || ver?.currentTakeId) {
                lips.add(lang.toLowerCase())
              }
            }
          }
        }
      }

      return {
        availableStreamLanguages: Array.from(avail),
        renderedStreamLanguages: Array.from(rendered),
        audioDubLanguages: Array.from(dubs),
        lipSyncedLanguages: Array.from(lips),
      }
    }, [streams, rawScenes, sceneProductionState])

  const masterStream = streams.find((s) => s.language === 'en' && s.mp4Url) || streams.find((s) => s.mp4Url)
  const enBundle = publishingState.youtubeByLanguage.en

  return (
    <div className="flex flex-col gap-3 overflow-y-auto pr-1 pb-4">
      {/* Sub-Studio Pill Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1.5 shrink-0">
        {[
          {
            id: 'packaging' as const,
            label: 'Packaging Lab (2K CTR)',
            icon: Sparkles,
            activeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
          },
          {
            id: 'shorts' as const,
            label: 'Viral Shorts (9:16)',
            icon: Smartphone,
            activeClass: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200',
          },
          {
            id: 'global' as const,
            label: 'Global Autopilot',
            icon: Globe2,
            activeClass: 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200',
          },
          {
            id: 'brand' as const,
            label: 'Brand Kit & Show Notes',
            icon: Palette,
            activeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
          },
        ].map((tab) => {
          const Icon = tab.icon
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition',
                subTab === tab.id
                  ? tab.activeClass
                  : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{tab.label}</span>
            </button>
          )
        })}
      </div>

      {subTab === 'packaging' && (
        <PackagingLabPanel
          projectId={projectId}
          projectTitle={projectTitle}
          episodeSynopsis={episodeSynopsis}
          openingHookScript={openingHookScript}
          language="en"
          hostPortraitCandidates={hostPortraitCandidates}
          studioLocationCandidates={studioLocationCandidates}
          initialTitle={enBundle?.title || projectTitle}
          initialThumbnailUrl={enBundle?.thumbnailUrl}
          onSaveToYoutubeBundle={async ({
            language,
            title,
            thumbnailUrl,
            thumbnailHeadline,
            basePhotoUrl,
          }) => {
            if (basePhotoUrl) setEditorialBasePhotoUrl(basePhotoUrl)
            const nextMetadata = upsertYoutubeBundle(metaObj, language, {
              title,
              thumbnailUrl,
              thumbnailPrompt: thumbnailHeadline,
              status: 'ready',
            })
            await onSaveMetadata(nextMetadata)
          }}
        />
      )}

      {subTab === 'shorts' && (
        <ShortsRepurposerPanel
          projectId={projectId}
          projectTitle={projectTitle}
          language="en"
          masterVideoUrl={masterStream?.mp4Url ?? undefined}
          scenes={shortsScenes}
        />
      )}

      {subTab === 'global' && (
        <GlobalChannelAutopilotPanel
          projectId={projectId}
          projectTitle={projectTitle}
          sourceTitle={enBundle?.title || projectTitle || 'Untitled Episode'}
          sourceDescription={enBundle?.description || episodeSynopsis}
          sourceThumbnailHeadline={enBundle?.thumbnailPrompt || ''}
          sourceBasePhotoUrl={editorialBasePhotoUrl || enBundle?.thumbnailUrl || ''}
          sourceTags={enBundle?.tags || []}
          youtubeByLanguage={publishingState.youtubeByLanguage}
          availableStreamLanguages={availableStreamLanguages}
          renderedStreamLanguages={renderedStreamLanguages}
          audioDubLanguages={audioDubLanguages}
          lipSyncedLanguages={lipSyncedLanguages}
          onSaveLocalizedBundles={async (updates: Record<string, Partial<YoutubePublishBundle>>) => {
            const nextMetadata = upsertYoutubeBundles(metaObj, updates)
            await onSaveMetadata(nextMetadata)
          }}
        />
      )}

      {subTab === 'brand' && (
        <CreatorBrandKitPanel
          projectId={projectId}
          projectTitle={projectTitle}
          metadata={metaObj}
          language="en"
          scenesForShowNotes={showNotesScenes}
          onSaveMetadata={onSaveMetadata}
        />
      )}
    </div>
  )
}

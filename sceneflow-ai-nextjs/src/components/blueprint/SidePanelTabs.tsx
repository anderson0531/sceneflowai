'use client'

import { useTranslations } from 'next-intl'

import React, { useState } from 'react'
import { ASSISTANT } from '@/lib/constants/assistant'
import { Users, X, Copy, Check, Link2, Radar, Lightbulb, Download, Calculator, Film } from 'lucide-react'
import { BlueprintExportDialog } from '@/components/blueprint/BlueprintExportDialog'
import { NarrativeReasoningPanel } from './NarrativeReasoningPanel'
import { AudienceResonancePanelV3 } from './AudienceResonancePanelV3'
import { BlueprintCostEstimatorPanel } from './BlueprintCostEstimatorPanel'
import { cn } from '@/lib/utils'
import { useGuideStore } from '@/store/useGuideStore'
import { BlueprintCollabChat } from './BlueprintCollabChat'
import { Sparkles, Loader2 } from 'lucide-react'
import type { BlueprintAudienceRecommendation } from '@/lib/types/audienceResonance'
import type {
  AudienceDefinition,
  PersistedBlueprintAudienceResonance,
  AudienceIntent,
} from '@/lib/types/audienceResonance'
import type { OpenBlueprintRefineOptions } from '@/lib/blueprint/openBlueprintRefine'
import { focusScopeForRecommendations } from '@/lib/treatment/resonanceFixInstructions'
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import { triggerBlueprintShareSectionAudio } from '@/lib/blueprint/createBlueprintShare'
import type {
  BlueprintSectionAudioStatus,
  BlueprintStoryboardMp4Entry,
} from '@/lib/blueprint/shareTypes'
import { BlueprintGeminiVoicePicker } from './BlueprintGeminiVoicePicker'
import { DirectorNoteBuilderDialog } from '@/components/tts/DirectorNoteBuilderDialog'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL,
} from '@/lib/tts/blueprintTtsConstants'
import { formatGeminiVoiceSelectedLabel, getGeminiVoice } from '@/lib/tts/geminiVoiceCatalog'
import { VOICE_DIRECTION_COPY } from '@/lib/blueprint/blueprintGlossary'

interface SidePanelTabsProps {
  onClose?: () => void
  sessionId: string | null
  shareUrl: string | null
  onShare: (opts?: { forceNew?: boolean; listenOnly?: boolean }) => void
  isSharing: boolean
  listenOnly?: boolean
  onListenOnlyChange?: (next: boolean) => void
  onProceedToScripting?: () => void
  projectId?: string
  audienceDefinition?: AudienceDefinition | null
  onAudienceDefinitionSave?: (def: AudienceDefinition) => Promise<void>
  onAnalysisComplete?: (persisted: PersistedBlueprintAudienceResonance) => void
  savedBlueprintAR?: PersistedBlueprintAudienceResonance | null
  legacyIntent?: AudienceIntent | null
  contentIntent?: import('@/lib/content/contentIntent').ContentIntent | null
  shareToken?: string | null
  onOpenBlueprintRefine?: (opts: OpenBlueprintRefineOptions) => void
  /** Increment to switch to the Collaborate tab (e.g. after creating a link). */
  collaborationTabSignal?: number
  /** Increment to switch to the Resonance tab (e.g. after first generation). */
  resonanceTabSignal?: number
  /** Increment to switch to the Reasoning tab (e.g. from "Why these choices?"). */
  foundationTabSignal?: number
  /** Increment to switch to the Budget & Cost Estimator tab. */
  budgetTabSignal?: number
  projectMetadata?: Record<string, unknown> | null
  onProjectMetadataPatched?: (patch: Record<string, unknown>) => void
  onScrollToSection?: (section: string) => void
  /** Language the stored creative / AR text was written in. */
  contentI18n?: import('@/i18n/content/entityI18n').EntityI18n
}

export function SidePanelTabs({ 
  onClose, 
  sessionId, 
  shareUrl, 
  onShare, 
  isSharing, 
  onProceedToScripting,
  projectId,
  audienceDefinition,
  onAudienceDefinitionSave,
  onAnalysisComplete,
  savedBlueprintAR,
  legacyIntent,
  contentIntent,
  onOpenBlueprintRefine,
  shareToken,
  listenOnly = false,
  onListenOnlyChange,
  collaborationTabSignal = 0,
  resonanceTabSignal = 0,
  foundationTabSignal = 0,
  budgetTabSignal = 0,
  projectMetadata,
  onProjectMetadataPatched,
  onScrollToSection,
  contentI18n,
}: SidePanelTabsProps) {
  const t = useTranslations('blueprint.sidePanel')
  const tc = useTranslations('common')
  // Opens on the first tab. Defaulting to the third one left the panel showing
  // Narrative while Resonance sat highlighted-but-inactive at the left edge.
  const [activeTab, setActiveTab] = useState<'resonance' | 'collaboration' | 'budget' | 'reasoning'>(
    'resonance'
  )

  React.useEffect(() => {
    if (collaborationTabSignal > 0) {
      setActiveTab('collaboration')
    }
  }, [collaborationTabSignal])

  React.useEffect(() => {
    if (resonanceTabSignal > 0) {
      setActiveTab('resonance')
    }
  }, [resonanceTabSignal])

  React.useEffect(() => {
    if (foundationTabSignal > 0) {
      setActiveTab('reasoning')
    }
  }, [foundationTabSignal])

  React.useEffect(() => {
    if (budgetTabSignal > 0) {
      setActiveTab('budget')
    }
  }, [budgetTabSignal])
  const { guide } = useGuideStore()
  const { updateTreatmentVariant } = useGuideStore() as any
  const activeVariantId = (guide as any)?.selectedTreatmentId || ((guide as any)?.treatmentVariants?.[0]?.id)
  
  // Get the current treatment variant for resonance analysis
  const currentTreatment = React.useMemo(() => {
    const variants = (guide as any)?.treatmentVariants || []
    return variants.find((v: any) => v.id === activeVariantId) || variants[0] || null
  }, [guide, activeVariantId])
  
  // Handle treatment updates from resonance fixes
  const handleTreatmentUpdate = React.useCallback((updatedTreatment: any) => {
    if (updatedTreatment?.id && updateTreatmentVariant) {
      updateTreatmentVariant(updatedTreatment.id, updatedTreatment)
      console.log('[SidePanelTabs] Treatment updated from resonance fix:', updatedTreatment.id)
    }
  }, [updateTreatmentVariant])

  return (
    <div className="h-full flex flex-col bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 border-l border-slate-800">
      {/* Header with Tabs */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 bg-slate-900/70">
        <div role="tablist" className="flex items-center gap-1">
          <button
            role="tab"
            aria-selected={activeTab === 'resonance'}
            onClick={() => setActiveTab('resonance')}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all',
              activeTab === 'resonance'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            )}
          >
            <Radar size={14} />
            <span>{t('tabs.resonance')}</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'collaboration'}
            onClick={() => setActiveTab('collaboration')}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all',
              activeTab === 'collaboration'
                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            )}
          >
            <Users size={14} />
            <span>{t('tabs.collaborate')}</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'budget'}
            onClick={() => setActiveTab('budget')}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all',
              activeTab === 'budget'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            )}
          >
            <Calculator size={14} />
            <span>Budget</span>
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'reasoning'}
            onClick={() => setActiveTab('reasoning')}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all',
              activeTab === 'reasoning'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
            )}
          >
            <Lightbulb size={14} />
            <span>{t('tabs.reasoning')}</span>
          </button>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 rounded-lg transition-colors"
            title={tc('actions.close')}
            aria-label={tc('actions.close')}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        {activeTab === 'resonance' ? (
          <AudienceResonancePanelV3
            treatment={currentTreatment}
            projectId={projectId}
            audienceDefinition={audienceDefinition}
            savedBlueprintAR={savedBlueprintAR}
            legacyIntent={legacyIntent}
            contentIntent={contentIntent}
            onTreatmentUpdate={handleTreatmentUpdate}
            onProceedToScripting={onProceedToScripting}
            onAudienceDefinitionSave={onAudienceDefinitionSave}
            onAnalysisComplete={onAnalysisComplete}
            onOpenBlueprintRefine={onOpenBlueprintRefine}
            onScrollToSection={onScrollToSection}
            contentI18n={contentI18n}
          />
        ) : activeTab === 'budget' ? (
          <BlueprintCostEstimatorPanel
            projectId={projectId}
            treatment={currentTreatment}
            projectMetadata={projectMetadata}
            onProjectMetadataPatched={onProjectMetadataPatched}
          />
        ) : activeTab === 'reasoning' ? (
          <div className="h-full overflow-y-auto">
            <NarrativeReasoningPanel
              reasoning={(currentTreatment as any)?.narrative_reasoning ?? null}
              contentI18n={contentI18n}
            />
          </div>
        ) : (
          <CollaborationContent 
            sessionId={sessionId}
            shareToken={shareToken}
            shareUrl={shareUrl}
            onShare={onShare}
            isSharing={isSharing}
            listenOnly={listenOnly}
            onListenOnlyChange={onListenOnlyChange}
            onOpenBlueprintRefine={onOpenBlueprintRefine}
            treatmentVariant={currentTreatment}
            projectName={(guide as any)?.title || 'Blueprint'}
          />
        )}
      </div>
    </div>
  )
}

// Inline collaboration content (not a modal overlay)
function CollaborationContent({
  sessionId,
  shareToken,
  shareUrl,
  onShare,
  isSharing,
  listenOnly = false,
  onListenOnlyChange,
  onOpenBlueprintRefine,
  treatmentVariant,
  projectName,
}: {
  sessionId: string | null
  shareToken: string | null | undefined
  shareUrl: string | null
  onShare: (opts?: { forceNew?: boolean; listenOnly?: boolean }) => void
  isSharing: boolean
  listenOnly?: boolean
  onListenOnlyChange?: (next: boolean) => void
  onOpenBlueprintRefine?: (opts: OpenBlueprintRefineOptions) => void
  treatmentVariant?: Record<string, unknown> | null
  projectName?: string
}) {
  const t = useTranslations('blueprint.sidePanel')
  const tc = useTranslations('common')
  const tChips = useTranslations('blueprint.chips')
  const [subTab, setSubTab] = useState<'feedback' | 'team' | 'messages'>('feedback')
  const [feedback, setFeedback] = React.useState<any[]>([])
  const [participants, setParticipants] = React.useState<
    Array<{ id: string; name: string; lastMessage?: { text: string } | null }>
  >([])
  const [loading, setLoading] = React.useState(false)
  const [copied, setCopied] = React.useState(false)
  const [synthesizing, setSynthesizing] = React.useState(false)
  const [recommendations, setRecommendations] = React.useState<BlueprintAudienceRecommendation[]>([])
  const [selectedRecIds, setSelectedRecIds] = React.useState<Set<string>>(new Set())
  const [revoking, setRevoking] = React.useState(false)
  const [audioRefreshing, setAudioRefreshing] = React.useState(false)
  const [audioGenPhase, setAudioGenPhase] = React.useState<'sections' | 'beats' | null>(null)
  const [audioLanguage, setAudioLanguage] = React.useState('en')
  const [audioStatus, setAudioStatus] = React.useState<BlueprintSectionAudioStatus | undefined>()
  const [publishedAudioLanguages, setPublishedAudioLanguages] = React.useState<string[]>([])
  const [sectionCountsByLang, setSectionCountsByLang] = React.useState<Record<string, number>>({})
  const [beatCountsByLang, setBeatCountsByLang] = React.useState<Record<string, number>>({})
  const [totalBeatsCount, setTotalBeatsCount] = React.useState<number>(0)
  const [audioVoiceId, setAudioVoiceId] = React.useState(DEFAULT_BLUEPRINT_GEMINI_VOICE)
  const [audioVoiceName, setAudioVoiceName] = React.useState(DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL)
  const [audioDirectorNotes, setAudioDirectorNotes] = React.useState('')
  const [voicePickerOpen, setVoicePickerOpen] = React.useState(false)
  const [directorNotesOpen, setDirectorNotesOpen] = React.useState(false)
  const [exportOpen, setExportOpen] = React.useState(false)
  const [storyboardMp4ByLanguage, setStoryboardMp4ByLanguage] = React.useState<
    Record<string, BlueprintStoryboardMp4Entry>
  >({})
  const [renderingMp4, setRenderingMp4] = React.useState(false)

  const token = shareToken || (shareUrl ? shareUrl.split('/blueprint/share/')[1]?.split('?')[0] : null)
  const audioLangInitTokenRef = React.useRef<string | null>(null)

  const refreshShareAudioMeta = React.useCallback(async () => {
    if (!token) return
    try {
      const r = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      })
      const j = await r.json()
      if (j?.success) {
        setAudioStatus(j.payload?.sectionAudioStatus)
        if (j.payload?.sectionAudioLanguage && audioLangInitTokenRef.current !== token) {
          audioLangInitTokenRef.current = token
          setAudioLanguage(j.payload.sectionAudioLanguage)
        }
        if (j.payload?.sectionAudioVoiceId) {
          const id = j.payload.sectionAudioVoiceId as string
          const resolvedId = id.startsWith('gemini-') ? id : DEFAULT_BLUEPRINT_GEMINI_VOICE
          setAudioVoiceId(resolvedId)
          const catalogEntry = getGeminiVoice(resolvedId)
          setAudioVoiceName(
            catalogEntry
              ? formatGeminiVoiceSelectedLabel({
                  name: catalogEntry.displayName,
                  gender: catalogEntry.gender,
                })
              : DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL
          )
        }
        if (typeof j.payload?.sectionAudioDirectorNotes === 'string') {
          setAudioDirectorNotes(j.payload.sectionAudioDirectorNotes)
        }
        const byLang = (j.payload?.sectionAudioByLanguage || {}) as Record<
          string,
          Record<string, { url?: string }>
        >
        const beatsByLang = (j.payload?.beatAudioByLanguage || {}) as Record<
          string,
          Record<string, { url?: string }>
        >
        const rawBeats = Array.isArray(j.payload?.treatment?.beats)
          ? (j.payload.treatment.beats as Array<unknown>).slice(0, 24)
          : []
        setTotalBeatsCount(rawBeats.length)

        const secCounts: Record<string, number> = {}
        const counts: Record<string, number> = {}
        const langSet = new Set<string>()
        for (const [code, map] of Object.entries(byLang)) {
          const secReady = map
            ? Object.values(map).filter((entry) => Boolean(entry?.url)).length
            : 0
          if (secReady > 0) {
            secCounts[code] = secReady
            langSet.add(code)
          }
        }
        for (const [code, beatMap] of Object.entries(beatsByLang)) {
          const ready = beatMap
            ? Object.values(beatMap).filter((entry) => Boolean(entry?.url)).length
            : 0
          if (ready > 0) {
            counts[code] = ready
            langSet.add(code)
          }
        }
        setSectionCountsByLang(secCounts)
        setBeatCountsByLang(counts)
        setPublishedAudioLanguages(Array.from(langSet))
        if (
          j.payload?.storyboardMp4ByLanguage &&
          typeof j.payload.storyboardMp4ByLanguage === 'object'
        ) {
          setStoryboardMp4ByLanguage(
            j.payload.storyboardMp4ByLanguage as Record<string, BlueprintStoryboardMp4Entry>
          )
        }
      }
    } catch {}
  }, [token])

  React.useEffect(() => {
    if (token) void refreshShareAudioMeta()
  }, [token, refreshShareAudioMeta])

  // Poll share metadata live while narration + Storyboard chapters are generating
  React.useEffect(() => {
    if (!token || (!audioRefreshing && audioStatus !== 'pending')) return
    const id = window.setInterval(() => {
      void refreshShareAudioMeta()
    }, 3000)
    return () => window.clearInterval(id)
  }, [token, audioRefreshing, audioStatus, refreshShareAudioMeta])

  const mp4LangKey = (audioLanguage || 'en').trim().toLowerCase()
  const activeMp4Entry = storyboardMp4ByLanguage[mp4LangKey] ?? null
  const isMp4InFlight =
    activeMp4Entry?.status === 'queued' || activeMp4Entry?.status === 'processing'

  // Poll Storyboard 1080p MP4 render status while Cloud Run FFmpeg job is active
  React.useEffect(() => {
    if (!token || !isMp4InFlight) return
    let cancelled = false
    const id = window.setInterval(() => {
      fetch(
        `/api/blueprint/share/${encodeURIComponent(token)}/render-mp4?lang=${encodeURIComponent(mp4LangKey)}`,
        { cache: 'no-store' }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then(async (data) => {
          if (cancelled || !data?.success || !data.render) return
          const nextEntry = data.render as BlueprintStoryboardMp4Entry
          setStoryboardMp4ByLanguage((prev) => ({
            ...prev,
            [mp4LangKey]: nextEntry,
          }))
          if (nextEntry.status === 'completed') {
            try {
              const { toast } = await import('sonner')
              toast.success(
                `1080p Storyboard MP4 (${mp4LangKey.toUpperCase()}) is ready and downloadable on the shared link.`
              )
            } catch {}
          } else if (nextEntry.status === 'failed') {
            try {
              const { toast } = await import('sonner')
              toast.error(nextEntry.error || 'Storyboard MP4 render failed')
            } catch {}
          }
        })
        .catch(() => {})
    }, 5000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [token, isMp4InFlight, mp4LangKey])

  const handleRenderStoryboardMp4 = async () => {
    if (!token || renderingMp4 || isMp4InFlight) return
    setRenderingMp4(true)
    try {
      const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/render-mp4`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: mp4LangKey }),
      })
      const data = await res.json().catch(() => ({}))
      const { toast } = await import('sonner')
      if (!res.ok || !data.success) {
        toast.error(data.error || 'Could not start Storyboard MP4 render')
        return
      }
      if (data.render) {
        const entry = data.render as BlueprintStoryboardMp4Entry
        setStoryboardMp4ByLanguage((prev) => ({
          ...prev,
          [mp4LangKey]: entry,
        }))
        if (entry.status === 'completed' && entry.downloadUrl) {
          toast.success('1080p Storyboard MP4 is already rendered and ready to download!')
        } else {
          toast.success(
            'Rendering 1080p Storyboard MP4 — once ready, it will appear for download on the shared Blueprint link.'
          )
        }
      }
    } catch {
      try {
        const { toast } = await import('sonner')
        toast.error('Network error while starting Storyboard MP4 render')
      } catch {}
    } finally {
      setRenderingMp4(false)
    }
  }

  const handleGenerateSectionAudio = async () => {
    if (!token) return
    setAudioRefreshing(true)
    setAudioGenPhase('sections')
    try {
      const result = await triggerBlueprintShareSectionAudio(token, {
        language: audioLanguage,
        voiceId: audioVoiceId,
        directorNotes: audioDirectorNotes,
        onProgress: (p) => {
          setAudioGenPhase(p.phase)
          if (p.phase === 'beats' && typeof p.beatsReady === 'number') {
            setBeatCountsByLang((prev) => ({
              ...prev,
              [audioLanguage]: Math.max(prev[audioLanguage] ?? 0, p.beatsReady ?? 0),
            }))
          }
          if (typeof p.totalBeats === 'number' && p.totalBeats > 0) {
            setTotalBeatsCount(p.totalBeats)
          }
        },
      })
      await refreshShareAudioMeta()
      const { toast } = await import('sonner')
      if (result.success) {
        const ready = result.beatsReady ?? 0
        const total = result.totalBeats ?? totalBeatsCount
        if (result.skipped) {
          toast.message(
            total > 0
              ? `Narration & all ${total} Storyboard chapters are already up to date (${audioLanguage})`
              : `Section audio is already up to date (${audioLanguage})`
          )
        } else if (result.inProgress) {
          toast.message(`Audio generation is already running (${audioLanguage})…`)
        } else if (total > 0 && ready < total) {
          const detail = result.lastError ? ` (${result.lastError})` : ''
          toast.message(
            `Published ${ready}/${total} Storyboard chapters (${audioLanguage})${detail} — click Generate Audio again to finish remaining`
          )
        } else if (result.failedCount && result.failedCount > 0 && result.lastError) {
          toast.warning(
            `Audio published with ${result.failedCount} skipped clip(s): ${result.lastError}`
          )
        } else {
          toast.success(
            total > 0
              ? `Published narration & ${ready}/${total} Storyboard chapters (${audioLanguage})`
              : `Published section narration (${audioLanguage})`
          )
        }
      } else {
        toast.error(result.error || 'Audio generation failed')
      }
    } catch {
      try {
        const { toast } = await import('sonner')
        toast.error('Audio generation failed')
      } catch {}
    } finally {
      setAudioRefreshing(false)
      setAudioGenPhase(null)
    }
  }

  const handleCopyLink = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      console.error('Copy failed:', e)
    }
  }

  const refreshFeedback = React.useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const r = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/feedback`, {
        cache: 'no-store',
      })
      const j = await r.json()
      if (j?.success) setFeedback(j.feedback || [])
    } catch {}
    setLoading(false)
  }, [token])

  React.useEffect(() => {
    if (!token) return
    refreshFeedback()
    ;(async () => {
      try {
        const r = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/participants`, {
          cache: 'no-store',
        })
        const j = await r.json()
        if (j?.success) setParticipants(j.participants || [])
      } catch {}
    })()
  }, [token, refreshFeedback])

  const handleSynthesize = async () => {
    if (!token) return
    setSynthesizing(true)
    try {
      const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/synthesize`, {
        method: 'POST',
      })
      const data = await res.json()
      if (data.success && Array.isArray(data.recommendations)) {
        setRecommendations(data.recommendations)
        setSelectedRecIds(new Set(data.recommendations.map((r: BlueprintAudienceRecommendation) => r.id)))
        try {
          const { toast } = require('sonner')
          toast.success('Recommendations ready')
        } catch {}
      } else {
        try {
          const { toast } = require('sonner')
          toast.error(data.error || 'Synthesis failed')
        } catch {}
      }
    } catch {
      try {
        const { toast } = require('sonner')
        toast.error('Synthesis failed')
      } catch {}
    } finally {
      setSynthesizing(false)
    }
  }

  const handleRevoke = async () => {
    if (!token || !confirm('Revoke this share link? Reviewers will no longer have access.')) return
    setRevoking(true)
    try {
      await fetch(`/api/blueprint/share/${encodeURIComponent(token)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revoke: true }),
      })
      try {
        const { toast } = require('sonner')
        toast.success('Link revoked')
      } catch {}
    } finally {
      setRevoking(false)
    }
  }

  const toggleRec = (id: string) => {
    setSelectedRecIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const hasShareLink = Boolean(sessionId && token && shareUrl)

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Export blueprint */}
      {treatmentVariant ? (
        <div className="shrink-0 px-3 py-3 border-b border-purple-500/20 bg-gradient-to-b from-purple-500/5 to-transparent">
          <div className="flex items-start gap-2">
            <div className="w-9 h-9 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center shrink-0">
              <Download size={18} className="text-purple-300" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-white leading-tight">{t('collab.exportTitle')}</h3>
              <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">{t('collab.exportHint')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="mt-2.5 w-full px-3 py-2 rounded-lg border border-purple-500/30 bg-slate-900/50 hover:bg-purple-500/10 text-purple-100 text-sm font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Download size={16} />
            {t('collab.exportButton')}
          </button>
          <BlueprintExportDialog
            open={exportOpen}
            onOpenChange={setExportOpen}
            variant={treatmentVariant}
            projectName={projectName}
          />
        </div>
      ) : null}

      {/* Share CTA / link — always at top of Collaborate tab */}
      <div className="shrink-0 px-3 py-3 border-b border-purple-500/20 bg-gradient-to-b from-purple-500/10 to-transparent">
        <div className="flex items-start gap-2">
          <div className="w-9 h-9 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center shrink-0">
            <Users size={18} className="text-purple-300" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-white leading-tight">
              {hasShareLink
                ? listenOnly
                  ? t('collab.listenOnlyTitle')
                  : t('collab.reviewerLinkTitle')
                : t('collab.shareForFeedbackTitle')}
            </h3>
            <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">
              {listenOnly
                ? t('collab.listenOnlyHint')
                : hasShareLink
                  ? t('collab.reviewerLinkHint')
                  : t('collab.createLinkHint')}
            </p>
          </div>
        </div>

        <label className="mt-2.5 flex items-start gap-2 text-xs text-gray-300 cursor-pointer">
          <input
            type="checkbox"
            checked={listenOnly}
            onChange={(e) => {
              const next = e.target.checked
              onListenOnlyChange?.(next)
              if (hasShareLink) {
                onShare({ listenOnly: next })
              }
            }}
            className="mt-0.5 rounded border-gray-600"
          />
          <span>{t('collab.listenOnlyCheckbox')}</span>
        </label>

        {hasShareLink && shareUrl ? (
          <div className="mt-2.5 flex items-center gap-2">
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-0 bg-gray-900/70 rounded-lg px-2.5 py-2 text-xs text-purple-200 truncate border border-purple-500/25 hover:border-purple-400/40 transition-colors"
              title={shareUrl}
            >
              {shareUrl}
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              className="p-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white transition-colors shrink-0"
              title={copied ? t('collab.copied') : t('collab.copyLink')}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onShare({ listenOnly })}
            disabled={isSharing}
            className="mt-2.5 w-full px-3 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSharing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Users size={16} />
            )}
            <span>{isSharing ? t('collab.creatingLink') : t('collab.shareAndCollaborate')}</span>
          </button>
        )}

        {hasShareLink && (
          <div className="mt-3 space-y-2 rounded-lg border border-slate-700/50 bg-slate-900/40 p-2.5">
            <p className="text-[10px] uppercase tracking-wide text-gray-500">{t('collab.reviewerAudio')}</p>
            <GroupedLanguageSelector
              value={audioLanguage}
              onValueChange={setAudioLanguage}
              size="xs"
              intent="generate"
              disabled={audioRefreshing || audioStatus === 'pending'}
            />
            <button
              type="button"
              onClick={() => setVoicePickerOpen(true)}
              disabled={audioRefreshing || audioStatus === 'pending'}
              className="w-full px-3 py-2 rounded-lg border border-slate-600/60 bg-slate-800/40 text-white text-xs text-left truncate disabled:opacity-50"
            >
              {t('collab.voice', { name: audioVoiceName })}
            </button>
            <button
              type="button"
              onClick={() => setDirectorNotesOpen(true)}
              disabled={audioRefreshing || audioStatus === 'pending'}
              className="w-full px-3 py-2 rounded-lg border border-slate-600/60 bg-slate-800/40 text-gray-300 text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-purple-400" />
              {audioDirectorNotes.trim() ? VOICE_DIRECTION_COPY.set : VOICE_DIRECTION_COPY.sectionLabel}
            </button>
            <button
              type="button"
              onClick={handleGenerateSectionAudio}
              disabled={audioRefreshing || audioStatus === 'pending'}
              className="w-full px-3 py-2 rounded-lg bg-purple-600/80 hover:bg-purple-500 text-white text-xs font-medium disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {audioRefreshing || audioStatus === 'pending' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : null}
              {audioRefreshing
                ? audioGenPhase === 'beats'
                  ? totalBeatsCount > 0
                    ? `Generating chapters (${beatCountsByLang[audioLanguage] ?? 0}/${totalBeatsCount})…`
                    : 'Generating Storyboard chapters…'
                  : (sectionCountsByLang[audioLanguage] ?? 0) > 0
                    ? `Generating sections (${sectionCountsByLang[audioLanguage]}/6)…`
                    : 'Generating sections…'
                : audioStatus === 'pending'
                  ? (sectionCountsByLang[audioLanguage] ?? 0) > 0
                    ? `Generating sections (${sectionCountsByLang[audioLanguage]}/6)…`
                    : t('collab.generatingAudio')
                  : t('collab.generateAudio')}
            </button>
            {publishedAudioLanguages.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                <span className="text-[10px] text-gray-500">Published:</span>
                {publishedAudioLanguages.map((code) => {
                  const chCount = beatCountsByLang[code] ?? 0
                  const complete = totalBeatsCount === 0 || chCount >= totalBeatsCount
                  return (
                    <span
                      key={code}
                      className={cn(
                        'rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase',
                        complete
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                      )}
                      title={
                        totalBeatsCount > 0
                          ? `${chCount}/${totalBeatsCount} Storyboard Player chapters published`
                          : 'Section narration published'
                      }
                    >
                      {code}
                      {totalBeatsCount > 0 ? ` · ${chCount}/${totalBeatsCount}` : ''}
                    </span>
                  )
                })}
              </div>
            ) : null}
            {totalBeatsCount > 0 &&
            (beatCountsByLang[audioLanguage] ?? 0) < totalBeatsCount &&
            !audioRefreshing &&
            audioStatus !== 'pending' ? (
              <p className="text-[10px] text-amber-300/90 leading-snug">
                Storyboard Player ({audioLanguage.toUpperCase()}):{' '}
                {beatCountsByLang[audioLanguage] ?? 0}/{totalBeatsCount} chapters narrated. Click{' '}
                {t('collab.generateAudio')} to publish chapter narration for viewers.
              </p>
            ) : null}
            {audioStatus ? (
              <p className="text-[10px] text-gray-500">
                {t('collab.status', { status: audioStatus })}
                {audioStatus === 'idle' ? t('collab.statusIdleHint') : ''}
              </p>
            ) : null}

            {/* Creator-triggered 1080p Storyboard MP4 export for the shared link */}
            <div
              data-testid="creator-storyboard-mp4-panel"
              className="pt-2 mt-1 border-t border-slate-700/60 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] uppercase tracking-wide text-gray-400 flex items-center gap-1">
                  <Film className="h-3 w-3 text-cyan-400" />
                  Storyboard MP4 ({mp4LangKey.toUpperCase()})
                </p>
                {activeMp4Entry?.status === 'completed' && activeMp4Entry.downloadUrl ? (
                  <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                    Ready on Share Link
                  </span>
                ) : null}
              </div>

              {activeMp4Entry?.status === 'completed' && activeMp4Entry.downloadUrl ? (
                <div className="flex items-center gap-1.5">
                  <a
                    href={activeMp4Entry.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/85 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download 1080p MP4
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleRenderStoryboardMp4()}
                    disabled={renderingMp4 || isMp4InFlight}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-600/70 bg-slate-800/60 hover:bg-slate-800 text-slate-200 text-xs font-medium disabled:opacity-50 transition"
                    title="Re-render 1080p MP4 if beats or audio changed"
                  >
                    Re-render
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRenderStoryboardMp4()}
                  disabled={renderingMp4 || isMp4InFlight || totalBeatsCount === 0}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100 text-xs font-medium disabled:opacity-50 flex items-center justify-center gap-2 transition"
                >
                  {renderingMp4 || isMp4InFlight ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Rendering 1080p MP4…</span>
                    </>
                  ) : (
                    <>
                      <Film className="h-3.5 w-3.5" />
                      <span>Render 1080p Storyboard MP4</span>
                    </>
                  )}
                </button>
              )}

              <p className="text-[10px] text-gray-500 leading-snug">
                {activeMp4Entry?.status === 'completed' && activeMp4Entry.downloadUrl
                  ? 'Collaborators can now download this 1080p MP4 directly on the shared Blueprint screen.'
                  : activeMp4Entry?.status === 'failed'
                    ? `Last render failed${activeMp4Entry.error ? `: ${activeMp4Entry.error}` : ''}. Click to retry.`
                    : 'Render a downloadable 1080p narrated MP4. Once ready, it appears for download on the shared Blueprint link.'}
              </p>

              {Object.entries(storyboardMp4ByLanguage).some(
                ([, entry]) => entry?.status === 'completed' && Boolean(entry.downloadUrl)
              ) ? (
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  <span className="text-[10px] text-gray-500">MP4 Ready:</span>
                  {Object.entries(storyboardMp4ByLanguage)
                    .filter(([, entry]) => entry?.status === 'completed' && Boolean(entry.downloadUrl))
                    .map(([langCode]) => (
                      <span
                        key={langCode}
                        className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-emerald-300"
                      >
                        {langCode}
                      </span>
                    ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => onShare({ forceNew: true, listenOnly })}
              disabled={isSharing}
              className="w-full text-[11px] text-purple-300/90 hover:text-purple-200 disabled:opacity-50 text-left"
            >
              {isSharing ? t('collab.creatingNewLink') : t('collab.createNewLink')}
            </button>
            <BlueprintGeminiVoicePicker
              open={voicePickerOpen}
              onOpenChange={setVoicePickerOpen}
              selectedVoiceId={audioVoiceId}
              onSelectVoice={(id, name) => {
                setAudioVoiceId(id)
                setAudioVoiceName(name)
              }}
            />
            <DirectorNoteBuilderDialog
              isOpen={directorNotesOpen}
              onClose={() => setDirectorNotesOpen(false)}
              initialPrompt={audioDirectorNotes}
              onSave={(prompt) => {
                setAudioDirectorNotes(prompt)
                setDirectorNotesOpen(false)
              }}
            />
          </div>
        )}
      </div>

      {!hasShareLink ? (
        <div className="flex-1 overflow-y-auto p-4">
          <p className="text-xs text-gray-500 leading-relaxed">{t('collab.emptyHint')}</p>
        </div>
      ) : (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">

      <div className="shrink-0 px-3 py-1.5 flex items-center justify-between border-b border-gray-800/40">
        <span className="text-[10px] text-gray-500">
          {t('collab.reviewCounts', {
            reviews: feedback.length,
            reviewers: participants.length,
          })}
        </span>
        <button
          type="button"
          onClick={handleRevoke}
          disabled={revoking}
          className="text-[10px] text-red-400/80 hover:text-red-300 disabled:opacity-50"
        >
          {t('collab.revokeLink')}
        </button>
      </div>

      <div className="flex items-center gap-1 px-3 py-2 border-b border-gray-800/40 flex-wrap">
        {/* The loop variable used to be named `t`, which shadowed the translator
            and forced these labels to be raw enum ids leaned on CSS capitalize. */}
        {(['feedback', 'team', 'messages'] as const).map((id) => (
          <button
            key={id}
            type="button"
            className={cn(
              'text-xs px-2 py-1 rounded',
              subTab === id ? 'bg-gray-800 text-white' : 'text-gray-400 hover:bg-gray-800/60'
            )}
            onClick={() => setSubTab(id)}
          >
            {t(`collab.subTabs.${id}`)}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {subTab === 'feedback' && (
          <div className="space-y-3">
            {loading && <div className="text-sm text-gray-400">{tc('status.loading')}</div>}
            {!loading && feedback.length === 0 && (
              <div className="text-sm text-gray-400 text-center py-6">{t('collab.noFeedback')}</div>
            )}
            {feedback.map((f: any) => (
              <div key={f.id} className="text-xs text-gray-300 rounded border border-gray-800 p-2 bg-gray-900/50">
                <div className="text-gray-400 mb-1 flex justify-between gap-2">
                  <span className="min-w-0">
                    {f.overallScore ? (
                      <span className="text-yellow-500 font-medium">{t('collab.scoreOutOfFive', { score: f.overallScore })}</span>
                    ) : null}{' '}
                    <span className="text-gray-200">{f.reviewerName}</span>
                    {f.preferred ? (
                      <span className="ml-1 text-emerald-400/90">{t('collab.preferred')}</span>
                    ) : null}
                  </span>
                  <span className="text-gray-500 shrink-0">
                    {new Date(f.createdAt).toLocaleString()}
                  </span>
                </div>
                {f.sections &&
                  Object.entries(f.sections).map(([sec, data]: [string, any]) => {
                    if (!data || typeof data !== 'object') return null
                    const hasContent =
                      data.score ||
                      data.tags?.length ||
                      data.strengths ||
                      data.concerns ||
                      data.suggestions
                    if (!hasContent) return null
                    return (
                      <div key={sec} className="mt-2 pt-1 border-t border-gray-800/60">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-gray-500 uppercase text-[10px] font-medium">
                            {sec}
                          </span>
                          {data.score ? (
                            <span className="text-amber-500/90 text-[10px]">{t('collab.scoreOutOfFive', { score: data.score })}</span>
                          ) : null}
                        </div>
                        {Array.isArray(data.tags) && data.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {data.tags.map((tagId: string) => (
                              <span
                                key={tagId}
                                className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300/90 text-[10px]"
                              >
                                {tChips(tagId)}
                              </span>
                            ))}
                          </div>
                        )}
                        {data.strengths && (
                          <p className="mt-0.5 text-emerald-400/80">
                            <span className="text-gray-500">+ </span>
                            {data.strengths}
                          </p>
                        )}
                        {data.concerns && (
                          <p className="mt-0.5">
                            <span className="text-gray-500">{t('collab.concerns')}</span>
                            {data.concerns}
                          </p>
                        )}
                        {data.suggestions && (
                          <p className="mt-0.5 text-gray-400">
                            <span className="text-gray-500">{t('collab.notes')}</span>
                            {data.suggestions}
                          </p>
                        )}
                      </div>
                    )
                  })}
                {f.freeformNotes && (
                  <p className="mt-2 pt-1 border-t border-gray-800/60 text-gray-400">
                    {f.freeformNotes}
                  </p>
                )}
              </div>
            ))}

            {feedback.length > 0 && (
              <button
                type="button"
                onClick={handleSynthesize}
                disabled={synthesizing}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-sm font-medium disabled:opacity-50"
              >
                {synthesizing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {t('collab.synthesize')}
              </button>
            )}

            {recommendations.length > 0 && (
              <div className="space-y-2 border-t border-gray-800 pt-3">
                <p className="text-xs text-gray-400 font-medium">{t('collab.synthesized')}</p>
                {recommendations.map((rec) => (
                  <label
                    key={rec.id}
                    className="flex gap-2 text-xs rounded border border-gray-800 p-2 bg-gray-900/60 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedRecIds.has(rec.id)}
                      onChange={() => toggleRec(rec.id)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="text-purple-400">{rec.fixSection}</span> — {rec.text}
                    </span>
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const selected = recommendations.filter((r) => selectedRecIds.has(r.id))
                    onOpenBlueprintRefine?.({
                      resonanceRecommendations: selected,
                      initialScope: focusScopeForRecommendations(selected),
                    })
                  }}
                  disabled={selectedRecIds.size === 0 || !onOpenBlueprintRefine}
                  className="w-full px-3 py-2 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100 text-sm font-medium disabled:opacity-50"
                >
                  {t('collab.openAssistant', { assistant: 'Blueprint Director' })}
                </button>
              </div>
            )}
          </div>
        )}

        {subTab === 'team' && token && (
          <BlueprintCollabChat shareToken={token} role="owner" variant="team" participants={participants} />
        )}

        {subTab === 'messages' && token && (
          <BlueprintCollabChat
            shareToken={token}
            role="owner"
            variant="dm"
            participants={participants}
          />
        )}
      </div>
    </div>
      )}
    </div>
  )
}

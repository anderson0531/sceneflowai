'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  BookOpen,
  Sparkles,
  ChevronRight,
  Play,
  Film,
  Edit2,
  RefreshCw,
  Check,
  X,
  Loader2,
  Plus,
  GripVertical,
  LayoutGrid,
  Clock,
  Square,
  Volume2,
  Mic,
  AlertTriangle,
  GitBranch,
  RotateCcw,
  Link2,
  Share2,
  Compass,
  Target,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/Input'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription
} from '@/components/ui/dialog'
import { VoiceSelectionDialog } from '@/components/tts/VoiceSelectionDialog'
import {
  DEFAULT_CINEMATIC_NARRATOR,
  getCinematicNarratorPreset,
} from '@/lib/tts/cinematicNarratorPresets'
import { useSeriesStudio } from '@/hooks/useSeries'
import { useProcessWithOverlay } from '@/hooks/useProcessWithOverlay'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useRouter, useParams, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import Link from 'next/link'
import { useContentTranslation } from '@/i18n/content/useContentTranslation'
import { EMPTY_ENTITY_I18N, readEntityI18n } from '@/i18n/content/entityI18n'
import {
  applySeriesTranslations,
  buildSeriesDisplayFields,
} from '@/i18n/content/buildSeriesDisplayFields'
import {
  getSeriesGreenlightTier,
  SeriesResonanceAnalysis,
  type AddEpisodesRequest,
  type EpisodeBlueprintResponse,
  type SeriesProductionBible,
  type SeriesResonanceAxis,
  type SeriesSeason,
  type SeriesStorylineMode,
} from '@/types/series'
import { SeriesSynopsisIdeation } from '@/components/series/SeriesSynopsisIdeation'
import {
  createProductionStrategyProfile,
  resolveProductionStrategyFromMetadata,
  type ProductionStrategyProfile,
} from '@/lib/production/productionStrategy'
import { createAudienceDefinition, type AudienceDefinition } from '@/lib/types/audienceResonance'
import type { SeriesSynopsisLock } from '@/lib/series/clarifySynopsis'
import {
  DEFAULT_SERIES_PRODUCTION_FORMAT,
  NEW_SERIES_EPISODE_COUNT,
} from '@/config/series/productionFormats'
import { readSeriesIdeationSeed, resolveSeriesStudioEntry } from '@/lib/series/seriesIdeation'
import { DEFAULT_ART_STYLE } from '@/lib/treatment/blueprintFoundation'
import { resolveContentIntentFromMetadata } from '@/lib/content/contentIntent'
import { SeriesResonancePanel } from '@/components/series/SeriesResonancePanel'
import { SeriesReferenceLibraryPanel } from '@/components/series/SeriesReferenceLibraryPanel'
import { SeriesPublishingPanel } from '@/components/series/SeriesPublishingPanel'
import { resolveFeaturedCharacter } from '@/lib/series/featuredCharacter'
import { SeriesHeroHealthStrip } from '@/components/series/SeriesHeroHealthStrip'
import { SeriesContinuityPanel } from '@/components/series/SeriesContinuityPanel'
import { getEpisodeDriftWarnings, UPDATE_EPISODE_CAST_INSTRUCTION } from '@/lib/series/seriesHealth'
import {
  readEpisodeNarration,
  readOverviewNarration,
  seriesEpisodeNarrationText,
  seriesOverviewNarrationText,
  withSavedSeriesNarration,
  type SavedSeriesNarration,
} from '@/lib/series/seriesNarrationSync'
import { useSeriesNarrationPlayer } from '@/hooks/useSeriesNarrationPlayer'
import { STUDIO_DISPLAY_NAMES } from '@/constants/studioDisplayNames'
import { applyOptimisticScoreDelta, axisDisplayLabel, normalizeSeriesResonanceAnalysis } from '@/lib/series/resonanceScoring'
import {
  ensureSeasons,
  formatSeasonEpisodeCode,
  getSeasonEpisodeNeighbors,
  groupEpisodesBySeason,
  resolveSeriesStorylineMode,
} from '@/lib/series/seasons'

const OVERVIEW_AR_AXES: SeriesResonanceAxis['id'][] = [
  'concept-originality',
  'character-depth',
  'episode-engagement',
  'story-arc-coherence',
  'commercial-viability',
]

// Common optimization templates for Edit Storyline
const STORYLINE_INSTRUCTION_TEMPLATES = [
  {
    id: 'raise-stakes',
    label: 'Raise the Stakes',
    text: 'Increase the tension and raise the stakes for the main characters across the series.'
  },
  {
    id: 'deepen-antagonist',
    label: 'Deepen Antagonist',
    text: 'Make the antagonist more complex, giving them clearer and more relatable motivations.'
  },
  {
    id: 'improve-pacing',
    label: 'Improve Pacing',
    text: 'Adjust the pacing to ensure a stronger mid-season hook and a more explosive finale.'
  },
  {
    id: 'flesh-out-world',
    label: 'Flesh Out the World',
    text: 'Add more rich details about the setting, lore, and rules of the world.'
  },
  {
    id: 'stronger-character-arcs',
    label: 'Stronger Character Arcs',
    text: 'Give the protagonist and main supporting characters more distinct emotional journeys.'
  }
]

export default function SeriesStudioPage() {
  const params = useParams()
  const searchParams = useSearchParams()
  const seriesId = params?.seriesId as string
  const { data: session } = useSession()
  const userId = session?.user?.id || null
  const router = useRouter()

  const {
    series,
    isLoading,
    isGenerating,
    error,
    updateSeries,
    generateStoryline,
    addMoreEpisodes,
    refreshSeries,
    setSeries,
    selectedEpisodeId,
    selectedEpisode,
    isStartingEpisode,
    setSelectedEpisodeId,
    startEpisode,
    editMode,
    setEditMode
  } = useSeriesStudio(seriesId, userId)

  const tStudio = useTranslations('series.studio')
  const tDetail = useTranslations('series.detail')
  const tFields = useTranslations('series.fields')
  const tContinuity = useTranslations('series.continuity')

  const seriesEntityI18n = useMemo(
    () => (series?.metadata ? readEntityI18n({ metadata: series.metadata }) : EMPTY_ENTITY_I18N),
    [series?.metadata]
  )
  const seriesDisplayFields = useMemo(
    () => buildSeriesDisplayFields(series, selectedEpisodeId),
    [series, selectedEpisodeId]
  )
  const { resolve: resolveSeriesContent, isLoading: isTranslatingSeries } = useContentTranslation({
    fields: seriesDisplayFields,
    i18n: seriesEntityI18n,
    enabled: Boolean(series),
  })
  const displaySeries = useMemo(
    () => (series ? applySeriesTranslations(series, resolveSeriesContent) : null),
    [series, resolveSeriesContent]
  )

  const [activeTab, setActiveTab] = useState(() => searchParams?.get('tab') || 'overview')
  const [continuitySection, setContinuitySection] = useState<
    'aesthetics' | 'key-events' | 'story-threads' | 'review-updates'
  >(() => {
    const s = searchParams?.get('section')
    if (s === 'key-events' || s === 'story-threads' || s === 'review-updates' || s === 'aesthetics') {
      return s
    }
    return 'aesthetics'
  })
  const [refLibrarySection, setRefLibrarySection] = useState<
    'cast' | 'locations' | 'props' | 'settings'
  >(() => {
    const s = searchParams?.get('section')
    if (s === 'cast' || s === 'locations' || s === 'props' || s === 'settings') return s
    return 'cast'
  })
  const [isAddingEpisodes, setIsAddingEpisodes] = useState(false)
  const [episodeCount, setEpisodeCount] = useState(NEW_SERIES_EPISODE_COUNT)
  const [format, setFormat] = useState(DEFAULT_SERIES_PRODUCTION_FORMAT)
  const [storylineMode, setStorylineMode] = useState<SeriesStorylineMode>('serialized')
  const [artStyle, setArtStyle] = useState(DEFAULT_ART_STYLE)
  const [artStyleSpec, setArtStyleSpec] = useState<import('@/lib/artStyle/globalArtStyle').ArtStyleSpec | null>(null)
  const [audienceDef, setAudienceDef] = useState<AudienceDefinition>(() =>
    createAudienceDefinition({ description: '', source: 'series' })
  )
  const [productionStrategy, setProductionStrategy] = useState<ProductionStrategyProfile>(() =>
    createProductionStrategyProfile('ai_hybrid')
  )
  const [lockedSynopsis, setLockedSynopsis] = useState<SeriesSynopsisLock | null>(null)
  const [synopsisDraft, setSynopsisDraft] = useState('')
  const [ideateSession, setIdeateSession] = useState(0)
  const [isIdeateDialogOpen, setIsIdeateDialogOpen] = useState(false)
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false)
  const [isResonancePanelOpen, setIsResonancePanelOpen] = useState(false)
  
  // Get initial analysis from series if available
  const [resonanceAnalysis, setResonanceAnalysis] = useState<SeriesResonanceAnalysis | null>(() => {
    // We'll safely parse the stored resonance_analysis in a useEffect instead
    return null
  })
  
  // Initialize analysis from series prop when it loads/changes
  useEffect(() => {
    const storedStrategy = resolveProductionStrategyFromMetadata(
      (series?.metadata as Record<string, unknown> | undefined) ?? null
    )
    if (storedStrategy) {
      setProductionStrategy(storedStrategy)
    }
    if (series?.metadata?.resonance_analysis) {
      setResonanceAnalysis((prev) =>
        normalizeSeriesResonanceAnalysis(series.metadata?.resonance_analysis, prev)
      )
    }
  }, [series?.metadata?.resonance_analysis])
  
  // Edit Storyline dialog state
  const [isEditStorylineOpen, setIsEditStorylineOpen] = useState(false)
  const [editInstruction, setEditInstruction] = useState('')
  const [editTargetAspect, setEditTargetAspect] = useState<'all' | 'plot' | 'characters' | 'episodes' | 'tone' | 'setting'>('all')
  const [editTargetEpisodes, setEditTargetEpisodes] = useState<number[] | undefined>(undefined)
  const [isEditingStoryline, setIsEditingStoryline] = useState(false)
  
  // Edit Title dialog state
  const [isEditTitleOpen, setIsEditTitleOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [isGeneratingTitles, setIsGeneratingTitles] = useState(false)
  const [titleRecommendations, setTitleRecommendations] = useState<string[]>([])
  
  // Processing overlay for generation
  const { execute: executeWithOverlay } = useProcessWithOverlay()

  // Track if we've auto-opened the dialog in this session to prevent loops
  const [hasAutoOpened, setHasAutoOpened] = useState(false)
  const autoGenerateStarted = useRef(false)

  const episodeProjects = useMemo(
    () =>
      (series?.episodeBlueprints || [])
        .filter((ep) => ep.projectId)
        .map((ep) => ({
          projectId: ep.projectId as string,
          label: `Ep ${ep.episodeNumber}: ${ep.title || 'Untitled'}`,
        })),
    [series?.episodeBlueprints]
  )

  const applyIdeationSeed = useCallback(() => {
    if (!series) return
    const seed = readSeriesIdeationSeed(series)
    setFormat(seed.format)
    setStorylineMode(seed.storylineMode)
    setEpisodeCount(seed.episodeCount)
    setArtStyle(seed.artStyle)
    setArtStyleSpec(seed.artStyleSpec)
    setAudienceDef(seed.audience)
    setLockedSynopsis(seed.locked)
    setSynopsisDraft(seed.draft)
    setIdeateSession((session) => session + 1)
  }, [series])

  const handleAutoGenerate = useCallback(async (meta: {
    ideaTopic?: string
    episodeCount?: number
    genre?: string
    tone?: string
    format?: string
    storylineMode?: SeriesStorylineMode
    artStyle?: string
  }) => {
    const topic = typeof meta.ideaTopic === 'string' ? meta.ideaTopic.trim() : ''
    if (!topic || !series) return
    const requestedEpisodes = meta.episodeCount || NEW_SERIES_EPISODE_COUNT
    const resolvedMode =
      meta.storylineMode === 'serialized' || meta.storylineMode === 'episodic'
        ? meta.storylineMode
        : resolveSeriesStorylineMode(series.productionBible, series.metadata)
    try {
      router.replace(`/dashboard/series/${series.id}`, { scroll: false })
      await updateSeries({ metadata: { pendingAutoGenerate: false } })
      const result = await executeWithOverlay(async () => {
        return await generateStoryline({
          topic,
          episodeCount: requestedEpisodes,
          genre: meta.genre && meta.genre !== 'any' ? meta.genre : undefined,
          tone: meta.tone && meta.tone !== 'any' ? meta.tone : undefined,
          format: meta.format || 'narrative',
          storylineMode: resolvedMode,
          artStyle: meta.artStyle || DEFAULT_ART_STYLE,
        })
      }, {
        message:
          resolvedMode === 'serialized'
            ? `Generating Season 1 (${requestedEpisodes}-episode continuous storyline)...`
            : `Generating ${requestedEpisodes} episode storyline...`,
        estimatedDuration: requestedEpisodes * 3 + 15,
        operationType: 'series-generation'
      })

      const gen = result?.generated as any
      const epCount = gen?.episodeCount ?? result?.series?.episodeBlueprints?.length ?? 0
      const base = epCount > 0 ? `Generated ${epCount} episode${epCount !== 1 ? 's' : ''}!` : 'Storyline updated.'
      toast.success(
        gen?.wasCapped && typeof gen.requestedEpisodeCount === 'number'
          ? `${base} (${gen.requestedEpisodeCount} requested — use “Add episodes” to reach your full season.)`
          : base
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate storyline')
      applyIdeationSeed()
      setIsIdeateDialogOpen(true)
    }
  }, [applyIdeationSeed, executeWithOverlay, generateStoryline, router, series, updateSeries])

  // Generate immediately after create. Open ideation only for an empty series that was not just created.
  useEffect(() => {
    if (!series || hasAutoOpened) return

    const hasContent = !!(series.productionBible?.synopsis || series.productionBible?.logline)
    const meta = (series.metadata || {}) as {
      ideaTopic?: string
      episodeCount?: number
      genre?: string
      tone?: string
      format?: string
      storylineMode?: SeriesStorylineMode
      pendingAutoGenerate?: boolean
      artStyle?: string
    }
    const searchAutoGenerate =
      searchParams?.get('autoGenerate') === 'true' ||
      (typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('autoGenerate') === 'true')
    const entry = resolveSeriesStudioEntry({
      hasContent,
      ideaTopic: meta.ideaTopic,
      pendingAutoGenerate: meta.pendingAutoGenerate === true,
      searchAutoGenerate,
    })

    if (entry === 'generate') {
      if (autoGenerateStarted.current) return
      autoGenerateStarted.current = true
      setHasAutoOpened(true)
      void handleAutoGenerate(meta)
      return
    }
    if (entry === 'wait') return

    if (entry === 'ideate') {
      applyIdeationSeed()
      setIsIdeateDialogOpen(true)
      setHasAutoOpened(true)
    }
  }, [series, hasAutoOpened, searchParams, applyIdeationSeed, handleAutoGenerate])

  // Must stay above loading/not-found returns — React error #310 if hook count changes after load.
  useEffect(() => {
    const tab = searchParams?.get('tab')
    const section = searchParams?.get('section')
    if (tab) setActiveTab(tab)
    if (section === 'cast' || section === 'locations' || section === 'props' || section === 'settings') {
      setRefLibrarySection(section)
    } else if (
      section === 'aesthetics' ||
      section === 'key-events' ||
      section === 'story-threads' ||
      section === 'review-updates'
    ) {
      setContinuitySection(section)
    }
  }, [searchParams])

  const openIdeation = useCallback(() => {
    applyIdeationSeed()
    setIsIdeateDialogOpen(true)
  }, [applyIdeationSeed])

  const handleIdeateDialogOpenChange = useCallback((open: boolean) => {
    setIsIdeateDialogOpen(open)
  }, [])

  const handleGenerate = async () => {
    const ideaTopic = lockedSynopsis?.synopsis.trim() || ''
    if (!ideaTopic) {
      toast.error('Confirm the synopsis before generating the series')
      return
    }

    // Close dialog immediately for better UX
    setIsIdeateDialogOpen(false)
    
    try {
      const hasAudience = !!audienceDef.description?.trim()
      await updateSeries({
        genre: lockedSynopsis?.genre,
        targetAudience: hasAudience ? audienceDef.description.trim() : undefined,
        metadata: {
          ideaTopic,
          format,
          storylineMode,
          artStyle,
          ...(artStyleSpec ? { artStyleSpec: { ...artStyleSpec, confirmed: true, source: 'series' } } : {}),
          genre: lockedSynopsis?.genre ?? null,
          tone: lockedSynopsis?.tone ?? null,
          episodeCount,
          synopsisLocked: true,
          audienceDefinition: hasAudience ? audienceDef : undefined,
          productionStrategy,
          contentIntent: resolveContentIntentFromMetadata({
            format,
            genre: lockedSynopsis?.genre,
          }),
        },
      })

      const result = await executeWithOverlay(async () => {
        return await generateStoryline({
          topic: ideaTopic,
          episodeCount,
          genre: lockedSynopsis?.genre,
          tone: lockedSynopsis?.tone,
          format,
          storylineMode,
          artStyle,
        })
      }, {
        message:
          storylineMode === 'serialized'
            ? `Generating Season 1 (${episodeCount}-episode continuous storyline)...`
            : `Generating ${episodeCount} episode storyline...`,
        estimatedDuration: episodeCount * 3 + 15,
        operationType: 'series-generation'
      })

      const gen = result?.generated as
        | {
            episodeCount?: number
            wasCapped?: boolean
            requestedEpisodeCount?: number
          }
        | undefined
      const epCount =
        gen?.episodeCount ??
        result?.series?.episodeBlueprints?.length ??
        0
      const base =
        epCount > 0
          ? `Generated ${epCount} episode${epCount !== 1 ? 's' : ''}!`
          : 'Storyline updated.'
      toast.success(
        gen?.wasCapped && typeof gen.requestedEpisodeCount === 'number'
          ? `${base} (${gen.requestedEpisodeCount} requested — use “Add episodes” to reach your full season.)`
          : base
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate storyline')
      setIsIdeateDialogOpen(true)
    }
  }

  const handleStartEpisode = async (episodeId: string) => {
    try {
      console.log(`[DEBUG_START_PROJECT] Initiating startEpisode for: ${episodeId}`);
      toast.loading('Initializing episode project...', { id: 'start-ep' });
      const result = await startEpisode(episodeId)
      console.log(`[DEBUG_START_PROJECT] Success. Project ID: ${result.project.id}`);
      toast.success(`Started Episode ${result.episode.episodeNumber}`, { id: 'start-ep' })
      await refreshSeries()
      router.push(`/dashboard/studio/${result.project.id}?primeBlueprint=true`)
    } catch (err) {
      console.error(`[DEBUG_START_PROJECT] Error starting episode:`, err);
      toast.error(err instanceof Error ? err.message : 'Failed to start episode', { id: 'start-ep' })
    }
  }

  const handleRegenerateField = async (field: string) => {
    if (!series) return

    try {
      await generateStoryline({
        topic: series.productionBible?.synopsis || series.title,
        regenerateField: field as any,
        preserveExisting: true,
        genre: series.genre || undefined
      })
      toast.success(`Regenerated ${field}`)
    } catch (err) {
      toast.error(`Failed to regenerate ${field}`)
    }
  }

  const handleAddMoreEpisodes = async (options?: AddEpisodesRequest) => {
    if (!series) return

    const req: AddEpisodesRequest = { count: 5, ...options }
    setIsAddingEpisodes(true)
    try {
      const result = await executeWithOverlay(
        async () => await addMoreEpisodes(req),
        {
          message: req.newSeason
            ? `Planning & generating ${req.seasonTitle || 'new season'} (${req.count ?? 5} episodes)...`
            : `Generating ${req.count ?? 5} more episodes${req.seasonNumber ? ` for Season ${req.seasonNumber}` : ''}...`,
          estimatedDuration: (req.count ?? 5) * 3 + 12,
          operationType: 'series-generation',
        }
      )
      if (req.newSeason && result?.season) {
        toast.success(`Created ${result.season.title} with ${result.added} episodes!`)
      } else {
        toast.success(`Added ${result?.added ?? req.count ?? 5} episodes!`)
      }
      return result
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add episodes')
      return null
    } finally {
      setIsAddingEpisodes(false)
    }
  }

  const handleUpdateSeason = async (
    seasonNumber: number,
    patch: Partial<Pick<SeriesSeason, 'title' | 'storylineMode' | 'seasonArc'>>
  ) => {
    if (!series) return
    const currentSeasons = ensureSeasons(
      series.productionBible,
      series.episodeBlueprints || [],
      series.metadata
    )
    const updatedSeasons = currentSeasons.map((s) =>
      s.number === seasonNumber ? { ...s, ...patch } : s
    )
    const nextSeriesMode =
      seasonNumber === 1 && patch.storylineMode
        ? patch.storylineMode
        : series.productionBible?.storylineMode
    try {
      await updateSeries({
        productionBible: {
          ...series.productionBible,
          ...(nextSeriesMode ? { storylineMode: nextSeriesMode } : {}),
          seasons: updatedSeasons,
        },
        ...(nextSeriesMode ? { metadata: { storylineMode: nextSeriesMode } } : {}),
      })
      toast.success(
        patch.storylineMode
          ? `Season ${seasonNumber} set to ${patch.storylineMode === 'serialized' ? 'Season-Long Storyline' : 'Episodic'}`
          : `Updated Season ${seasonNumber}`
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update season')
    }
  }

  // Resonance analysis handlers
  const handleAnalyzeResonance = useCallback(async (config?: { targetAudience?: string, targetMarkets?: string[], audienceDefinition?: unknown }): Promise<SeriesResonanceAnalysis> => {
    if (!series) throw new Error('No series loaded')
    
    const episodeCount = series.episodeCount || 10
    
    const result = await executeWithOverlay(async () => {
      const response = await fetch(`/api/series/${series.id}/analyze-resonance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config || {})
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to analyze series')
      }
      
      const data = await response.json()
      return data.analysis
    }, {
      message: `Analyzing ${episodeCount} episodes for audience resonance...`,
      estimatedDuration: Math.max(30, episodeCount * 2),
      operationType: 'series-analysis'
    })
    
    const normalized = normalizeSeriesResonanceAnalysis(result)

    // Also update the series data locally so the score persists without a full refresh immediately
    if (series) {
      series.metadata = {
        ...(series.metadata || {}),
        resonance_analysis: normalized,
        ...(config?.audienceDefinition
          ? { audienceDefinition: config.audienceDefinition }
          : {})
      }
      if (config?.targetAudience !== undefined) {
        series.targetAudience = config.targetAudience
      }
    }

    setResonanceAnalysis(normalized)
    return normalized
  }, [series, executeWithOverlay])

  const handleApplyResonanceFix = useCallback(async (
    insightId: string,
    fixSuggestion: string,
    targetSection: string,
    targetId?: string,
    extras?: {
      title?: string
      category?: string
      axisId?: string
      estimatedImpact?: number
    }
  ) => {
    if (!series) throw new Error('No series loaded')
    
    const targetLabel = targetId 
      ? `${targetSection} (${targetId})` 
      : targetSection
    const delta = Math.max(0, Math.round(Number(extras?.estimatedImpact) || 0))
    
    const result = await executeWithOverlay(async () => {
      const response = await fetch(`/api/series/${series.id}/apply-fix`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          insightId,
          fixSuggestion,
          targetSection,
          targetId,
          title: extras?.title,
          category: extras?.category,
          axisId: extras?.axisId,
          estimatedImpact: extras?.estimatedImpact,
        })
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || 'Failed to apply fix')
      }
      
      return response.json()
    }, {
      message: `Applying fix to ${targetLabel}...`,
      estimatedDuration: 20,
      operationType: 'series-fix'
    })

    const nextScore =
      typeof result?.estimatedScore === 'number'
        ? result.estimatedScore
        : Math.min(100, (resonanceAnalysis?.greenlightScore.score ?? 0) + delta)

    if (resonanceAnalysis) {
      const updated = applyOptimisticScoreDelta(resonanceAnalysis, delta, insightId)
      if (updated.greenlightScore.score !== nextScore) {
        updated.greenlightScore = getSeriesGreenlightTier(nextScore)
      }
      setResonanceAnalysis(updated)
      series.metadata = {
        ...(series.metadata || {}),
        resonance_analysis: normalizeSeriesResonanceAnalysis(updated),
      }
    }

    await refreshSeries()
    toast.success(
      delta > 0
        ? `Fix applied. Score +${delta} (re-analyze when you want a full rescore).`
        : 'Fix applied. Re-analyze when you want a full rescore.'
    )
  }, [series, refreshSeries, executeWithOverlay, resonanceAnalysis])

  // Edit Storyline handler - for directed changes without full regeneration
  const savedTargetAudience = (() => {
    const definition = series?.metadata?.audienceDefinition as { description?: string } | undefined
    const fromDefinition = definition?.description?.trim()
    return fromDefinition || series?.targetAudience?.trim() || ''
  })()

  const handleEditStoryline = useCallback(async (opts?: {
    targetEpisodes?: number[]
    instruction?: string
    targetAspect?: string
  }) => {
    const instruction = (opts?.instruction ?? editInstruction).trim()
    const targetEpisodes = opts && 'targetEpisodes' in opts ? opts.targetEpisodes : editTargetEpisodes
    const targetAspect = opts?.targetAspect ?? editTargetAspect
    if (!series || !instruction) {
      toast.error('Please enter an instruction')
      return
    }
    
    setIsEditingStoryline(true)
    
    try {
      const result = await executeWithOverlay(async () => {
        const response = await fetch(`/api/series/${series.id}/edit-storyline`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instruction,
            targetAspect,
            targetEpisodes,
          })
        })
        
        if (!response.ok) {
          const error = await response.json()
          throw new Error(error.error || 'Failed to edit storyline')
        }
        
        return response.json()
      }, {
        message: `Applying "${instruction.slice(0, 50)}${instruction.length > 50 ? '...' : ''}" to storyline...`,
        estimatedDuration: 30,
        operationType: 'series-edit'
      })
      
      setIsEditStorylineOpen(false)
      setEditInstruction('')
      setEditTargetEpisodes(undefined)
      await refreshSeries()
      
      toast.success(`Applied ${result.changesApplied?.length || 0} changes to storyline`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to edit storyline')
    } finally {
      setIsEditingStoryline(false)
    }
  }, [series, editInstruction, editTargetAspect, editTargetEpisodes, executeWithOverlay, refreshSeries])

  const updateSeriesForAudience = () => {
    if (!savedTargetAudience) return
    void handleEditStoryline({
      targetAspect: 'all',
      targetEpisodes: undefined,
      instruction: `Update the storyline, characters, and locations so they match this target audience: "${savedTargetAudience}". Localize names, identities, settings, and episode events. Keep the episode count and the core dramatic structure.`,
    })
  }

  const openReshapeDialog = useCallback((episodeNumber?: number) => {
    setEditTargetEpisodes(episodeNumber ? [episodeNumber] : undefined)
    setIsEditStorylineOpen(true)
  }, [])

  // Title edit handlers
  const handleOpenEditTitle = () => {
    setNewTitle(series?.title || '')
    setTitleRecommendations([])
    setIsEditTitleOpen(true)
  }

  const handleSaveTitle = async () => {
    if (!newTitle.trim() || !series) return;
    try {
      await updateSeries({ title: newTitle.trim() });
      toast.success('Series title updated');
      setIsEditTitleOpen(false);
      await refreshSeries();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update title');
    }
  }

  const handleGenerateTitles = async () => {
    if (!series) return;
    setIsGeneratingTitles(true);
    try {
      const response = await fetch(`/api/series/${series.id}/generate-titles`, {
        method: 'POST'
      });
      if (!response.ok) throw new Error('Failed to generate titles');
      const data = await response.json();
      setTitleRecommendations(data.titles || []);
    } catch (err) {
      toast.error('Failed to generate title recommendations');
    } finally {
      setIsGeneratingTitles(false);
    }
  }

  const handleEditSpecificEpisode = (episodeNumber: number) => {
    setEditTargetAspect('episodes')
    setEditInstruction(`For Episode ${episodeNumber}:\n`)
    setIsEditStorylineOpen(true)
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
      </div>
    )
  }

  if (!series) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">
            {error ? 'Could not load series' : 'Series not found'}
          </h2>
          <p className="text-gray-400 mb-4">
            {error || "The series you're looking for doesn't exist."}
          </p>
          <Link href="/dashboard/series">
            <Button>Back to Series</Button>
          </Link>
        </div>
      </div>
    )
  }

  const bible = series.productionBible
  const episodes = series.episodeBlueprints || []
  const localizedSeries = displaySeries ?? series
  const displayBible = localizedSeries.productionBible ?? bible
  const displayEpisodes = localizedSeries.episodeBlueprints || episodes
  const navigateTab = (tab: string) => {
    setActiveTab(tab)
    router.replace(`/dashboard/series/${series.id}?tab=${tab}`, { scroll: false })
  }

  const seriesStatusLabel =
    {
      draft: tStudio('statusDraft'),
      active: tStudio('statusActive'),
      completed: tStudio('statusCompleted'),
      archived: tStudio('statusArchived'),
    }[series.status] ?? series.status

  const idleActionClass = 'border border-slate-700 bg-slate-900/60 text-slate-200 hover:bg-slate-800 hover:text-white'
  const directionActionClass = isEditStorylineOpen
    ? 'border border-cyan-400 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/25'
    : 'border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 hover:border-cyan-400/60'
  const resonanceActionClass = isResonancePanelOpen
    ? 'border border-purple-400 bg-purple-500/20 text-purple-100 hover:bg-purple-500/25'
    : 'border border-purple-500/40 bg-purple-500/10 text-purple-200 hover:bg-purple-500/20 hover:border-purple-400/60'
  const seriesTabClass =
    'text-slate-400 data-[state=active]:bg-slate-800/90 data-[state=active]:text-amber-300'

  return (
    <div className="min-h-full bg-slate-950 text-slate-50">
      <div className="border-b border-slate-800 bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-6">
          <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-sm text-slate-400">
            <Link href="/dashboard/series" className="hover:text-white">
              {tStudio('title') || STUDIO_DISPLAY_NAMES.series}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate text-slate-200">{localizedSeries.title}</span>
          </nav>

          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
            <div className="min-w-0">
              <div className="mb-2 flex items-center gap-3">
                {localizedSeries.genre ? (
                  <span className="rounded-full border border-slate-700 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-300">
                    {localizedSeries.genre}
                  </span>
                ) : null}
                <span className="text-xs text-slate-400">{seriesStatusLabel}</span>
                {isTranslatingSeries ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/10 px-2 py-0.5 text-[11px] text-purple-200">
                    <Loader2 className="h-3 w-3 animate-spin" />
                  </span>
                ) : null}
              </div>
              <div className="group mb-2 flex items-center gap-2">
                <h1 className="text-2xl font-bold text-white md:text-3xl">{localizedSeries.title}</h1>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleOpenEditTitle}
                  className="h-8 w-8 rounded-full opacity-60 transition-opacity hover:bg-slate-800 hover:opacity-100"
                  aria-label="Edit series title"
                  title="Edit series title"
                >
                  <Edit2 className="h-4 w-4 text-slate-300" />
                </Button>
              </div>
              <p className="max-w-xl text-sm text-slate-400 line-clamp-2">
                {displayBible?.logline || localizedSeries.logline || 'Generate a storyline to get started with your series.'}
              </p>
            </div>

            <div className="flex flex-shrink-0 flex-wrap items-center gap-2.5">
              {bible?.synopsis ? (
                <Button
                  variant="outline"
                  onClick={() => openReshapeDialog()}
                  className={directionActionClass}
                  aria-pressed={isEditStorylineOpen}
                >
                  <Compass className="h-4 w-4 mr-1.5" />
                  Series Director
                </Button>
              ) : null}
              <Button
                variant="outline"
                onClick={() => setIsResonancePanelOpen(true)}
                className={resonanceActionClass}
                aria-pressed={isResonancePanelOpen}
              >
                <Target className="h-4 w-4 mr-1.5" />
                {resonanceAnalysis?.greenlightScore?.score
                  ? `${tDetail('resonance')} · ${resonanceAnalysis.greenlightScore.score}`
                  : tDetail('resonance')}
              </Button>
              {bible?.synopsis ? (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => setIsResetConfirmOpen(true)}
                        className={idleActionClass}
                        aria-label="Reset Series"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Reset Series</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : (
                <Button
                  variant="primary"
                  onClick={openIdeation}
                >
                  Generate Series
                </Button>
              )}
            </div>
          </div>

          <SeriesHeroHealthStrip
            bible={displayBible}
            episodes={displayEpisodes}
            resonanceAnalysis={resonanceAnalysis}
            onNavigate={(tab) => navigateTab(tab)}
            onAnalyzeResonance={() => setIsResonancePanelOpen(true)}
          />
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6">
        <Tabs accent="series" value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6 h-auto border-slate-800 bg-slate-900/70 p-1">
            <TabsTrigger value="overview" className={seriesTabClass}>
              <LayoutGrid className="w-4 h-4" />
              {tDetail('productionBible')}
            </TabsTrigger>
            <TabsTrigger value="episodes" className={seriesTabClass}>
              <Film className="w-4 h-4" />
              {tDetail('episodes')}
              <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-xs">{series.episodeCount}</span>
            </TabsTrigger>
            <TabsTrigger value="continuity" className={seriesTabClass}>
              <GitBranch className="w-4 h-4" />
              {tContinuity('title')}
            </TabsTrigger>
            <TabsTrigger value="reference-library" className={seriesTabClass}>
              <BookOpen className="w-4 h-4" />
              {tDetail('referenceLibrary')}
            </TabsTrigger>
            <TabsTrigger value="publishing" className={seriesTabClass}>
              <Share2 className="w-4 h-4" />
              Publish &amp; Distribute
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview">
            <OverviewPanel
              series={localizedSeries}
              sourceSeries={series}
              resonanceAnalysis={resonanceAnalysis}
              onRegenerate={handleRegenerateField}
              isGenerating={isGenerating}
              onAnalyzeResonance={() => setIsResonancePanelOpen(true)}
              onNarrationSaved={(narration) => {
                setSeries((current) =>
                  current
                    ? {
                        ...current,
                        metadata: withSavedSeriesNarration(current.metadata, {
                          section: 'overview',
                          narration,
                        }),
                      }
                    : current
                )
              }}
              onOpenBibleSync={() => {
                setContinuitySection('review-updates')
                navigateTab('continuity')
              }}
            />
          </TabsContent>

          {/* Episodes Tab */}
          <TabsContent value="episodes">
            <EpisodesPanel
              episodes={displayEpisodes}
              sourceEpisodes={episodes}
              seriesId={series.id}
              bible={displayBible}
              onStartEpisode={handleStartEpisode}
              onSelectEpisode={setSelectedEpisodeId}
              onEditEpisode={handleEditSpecificEpisode}
              selectedEpisodeId={selectedEpisodeId}
              isStarting={isStartingEpisode}
              onAddMoreEpisodes={handleAddMoreEpisodes}
              onUpdateSeason={handleUpdateSeason}
              isAddingEpisodes={isAddingEpisodes}
              onReshapeEpisode={(episodeNumber, instruction) => {
                void handleEditStoryline({ targetEpisodes: [episodeNumber], instruction })
              }}
              userId={userId}
              isDirecting={isEditingStoryline}
              onConnected={refreshSeries}
              narrationMetadata={series.metadata}
              onNarrationSaved={(episodeId, narration) => {
                setSeries((current) =>
                  current
                    ? {
                        ...current,
                        metadata: withSavedSeriesNarration(current.metadata, {
                          section: 'episode',
                          episodeId,
                          narration,
                        }),
                      }
                    : current
                )
              }}
            />
          </TabsContent>

          <TabsContent value="continuity">
            <SeriesContinuityPanel
              seriesId={series.id}
              seriesTitle={localizedSeries.title}
              bible={displayBible}
              episodes={displayEpisodes}
              bibleEvents={
                (series.metadata as Record<string, unknown> | undefined)?.series_bible_events as
                  | import('@/types/series').SeriesBibleEvent[]
                  | undefined
              }
              initialSection={continuitySection}
              onRefresh={refreshSeries}
            />
          </TabsContent>

          <TabsContent value="reference-library">
            <SeriesReferenceLibraryPanel
              seriesId={series.id}
              seriesTitle={localizedSeries.title}
              bible={displayBible}
              episodeBlueprints={displayEpisodes}
              episodeProjects={episodeProjects}
              initialSection={refLibrarySection}
              onRegenerateCharacters={() => handleRegenerateField('characters')}
              onRegenerateLocations={() => handleRegenerateField('locations')}
              isGenerating={isGenerating}
              onRefresh={refreshSeries}
            />
          </TabsContent>

          <TabsContent value="publishing">
            <SeriesPublishingPanel
              seriesId={series.id}
              seriesTitle={localizedSeries.title}
              episodes={displayEpisodes}
            />
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={isResetConfirmOpen} onOpenChange={setIsResetConfirmOpen}>
        <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-md">
          <DialogHeader>
            <DialogTitle>Reset Series?</DialogTitle>
            <DialogDescription className="text-gray-400">
              This replaces the series bible and episode list. Projects already started on those episodes will be unlinked. Use Series Director to edit the storyline without starting over.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setIsResetConfirmOpen(false)} className="border-gray-600">
              Cancel
            </Button>
            <Button
              onClick={() => {
                setIsResetConfirmOpen(false)
                openIdeation()
              }}
              className="bg-amber-500 text-gray-950 hover:bg-amber-400"
            >
              Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ideate Dialog */}
      <Dialog open={isIdeateDialogOpen} onOpenChange={handleIdeateDialogOpenChange}>
        <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="pb-4 border-b border-gray-700/50">
            <DialogTitle className="text-lg">Generate Series</DialogTitle>
            <DialogDescription className="text-gray-400 text-sm mt-2">
              Lock the series bible, then produce each episode against it.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-gray-800 bg-gray-950/60 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-gray-200">Season 1 Length</p>
                <p className="text-[11px] text-gray-400">Episodes to plan for Season 1</p>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-gray-900 p-1 border border-gray-800">
                {[3, 5, 8, 10, 12].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setEpisodeCount(count)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      episodeCount === count
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {count} eps
                  </button>
                ))}
              </div>
            </div>

            {isIdeateDialogOpen ? (
              <SeriesSynopsisIdeation
                key={ideateSession}
                format={format}
                onFormatChange={setFormat}
                storylineMode={storylineMode}
                onStorylineModeChange={setStorylineMode}
                audience={audienceDef}
                onAudienceChange={setAudienceDef}
                artStyle={artStyle}
                artStyleSpec={artStyleSpec}
                onArtStyleChange={(nextStyle, nextSpec) => {
                  setArtStyle(nextStyle)
                  if (nextSpec) setArtStyleSpec(nextSpec)
                }}
                episodeCount={episodeCount}
                productionStrategy={productionStrategy}
                onProductionStrategyChange={setProductionStrategy}
                initialDraft={synopsisDraft}
                initialLock={lockedSynopsis}
                onLockedChange={setLockedSynopsis}
                seriesId={seriesId}
              />
            ) : null}

            <div className="flex items-center gap-3 pt-3">
              <Button
                variant="outline"
                onClick={() => setIsIdeateDialogOpen(false)}
                className="flex-1 border-gray-600 hover:bg-gray-800"
              >
                Cancel
              </Button>
              <Button
                onClick={handleGenerate}
                disabled={!lockedSynopsis?.synopsis.trim() || isGenerating}
                className="flex-1 bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-600 hover:to-purple-700 shadow-lg shadow-cyan-500/25"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  'Generate Series'
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Storyline Dialog */}
      <Dialog open={isEditStorylineOpen} onOpenChange={setIsEditStorylineOpen}>
        <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-lg">
          <DialogHeader className="pb-4 border-b border-gray-700/50">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500/20 to-orange-600/20 flex items-center justify-center border border-amber-500/30">
                <Edit2 className="w-4 h-4 text-amber-400" />
              </div>
              <span>Series Director</span>
            </DialogTitle>
            <DialogDescription className="text-gray-400 text-sm mt-2">
              Speak or type direction to reshape the series{editTargetEpisodes?.length ? ` (episode ${editTargetEpisodes.join(', ')})` : ''}. Targeted edits without regenerating everything.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                What would you like to change? <span className="text-amber-400">*</span>
              </label>
              <DictationTextarea
                placeholder="e.g., Make the antagonist more sympathetic, Add a romantic subplot between Maya and Daniel, Change episode 5 to focus on the team's first major failure..."
                value={editInstruction}
                onChange={setEditInstruction}
                className="bg-gray-800 border-gray-700 text-white min-h-24 focus:border-amber-500/50 focus:ring-amber-500/20"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Recommendations & Quick Edits
              </label>
              <div className="flex flex-wrap gap-2">
                {STORYLINE_INSTRUCTION_TEMPLATES.map(t => (
                  <Badge 
                    key={t.id} 
                    variant="outline" 
                    className="cursor-pointer hover:bg-amber-500/10 hover:text-amber-400 border-gray-700 transition-colors"
                    onClick={() => setEditInstruction(prev => prev ? `${prev}\n${t.text}` : t.text)}
                  >
                    {t.label}
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Focus Area <span className="text-gray-500 text-xs">(optional)</span>
              </label>
              <Select value={editTargetAspect} onValueChange={(v: any) => setEditTargetAspect(v)}>
                <SelectTrigger className="bg-gray-800 border-gray-700 focus:border-amber-500/50">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-gray-800 border-gray-700">
                  <SelectItem value="all">All aspects (auto-detect)</SelectItem>
                  <SelectItem value="plot">Plot & Story Arcs</SelectItem>
                  <SelectItem value="characters">Characters & Relationships</SelectItem>
                  <SelectItem value="episodes">Episode Content</SelectItem>
                  <SelectItem value="tone">Tone & Style</SelectItem>
                  <SelectItem value="setting">Setting & World</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 mt-1">
                Selecting a focus area helps preserve unrelated content.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-gray-950/40 p-3">
              <Button
                type="button"
                variant="outline"
                onClick={updateSeriesForAudience}
                disabled={!savedTargetAudience || isEditingStoryline}
                className="w-full border-amber-400/40 text-amber-100 hover:bg-amber-500/10"
              >
                Update for target audience
              </Button>
              <p className="mt-2 text-xs text-gray-400">
                {savedTargetAudience
                  ? savedTargetAudience
                  : 'Set the audience in Audience Resonance first.'}
              </p>
            </div>

            <div className="flex items-center gap-3 pt-3">
              <Button
                variant="outline"
                onClick={() => setIsEditStorylineOpen(false)}
                className="flex-1 border-gray-600 hover:bg-gray-800"
              >
                Cancel
              </Button>
              <Button
                onClick={() => handleEditStoryline()}
                disabled={!editInstruction.trim() || isEditingStoryline}
                className="flex-1 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 shadow-lg shadow-amber-500/25"
              >
                {isEditingStoryline ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Applying...
                  </>
                ) : (
                  <>
                    <Edit2 className="w-4 h-4 mr-2" />
                    Apply Changes
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Title Dialog */}
      <Dialog open={isEditTitleOpen} onOpenChange={setIsEditTitleOpen}>
        <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-md">
          <DialogHeader className="pb-4 border-b border-gray-700/50">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <div className="w-8 h-8 rounded-lg bg-gray-800 flex items-center justify-center border border-gray-700">
                <BookOpen className="w-4 h-4 text-gray-400" />
              </div>
              <span>Edit Series Title</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Edit the title of your series.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2">
                Title
              </label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="bg-gray-800 border-gray-700 text-white focus:border-cyan-500/50"
                placeholder="Enter series title"
                autoFocus
              />
            </div>
            
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-gray-300">
                  AI Recommendations
                </label>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={handleGenerateTitles}
                  disabled={isGeneratingTitles}
                  className="h-8 text-xs text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/10"
                >
                  {isGeneratingTitles ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 mr-1" />
                  )}
                  Generate Ideas
                </Button>
              </div>
              
              {titleRecommendations.length > 0 && (
                <div className="flex flex-col gap-2 mt-3">
                  {titleRecommendations.map((titleOption, idx) => (
                    <div 
                      key={idx}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-gray-700 bg-gray-800/50 hover:bg-gray-800 cursor-pointer transition-colors"
                      onClick={() => setNewTitle(titleOption)}
                    >
                      <span className="text-sm">{titleOption}</span>
                      <Check className={`w-4 h-4 ${newTitle === titleOption ? 'text-cyan-400' : 'text-transparent'}`} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-4 border-t border-gray-700/50 mt-4">
              <Button
                variant="outline"
                onClick={() => setIsEditTitleOpen(false)}
                className="flex-1 border-gray-600 hover:bg-gray-800"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSaveTitle}
                disabled={!newTitle.trim() || newTitle === series?.title}
                className="flex-1 bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-600 hover:to-purple-700"
              >
                Save Title
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Series Resonance Analysis Modal */}
      <Dialog open={isResonancePanelOpen} onOpenChange={setIsResonancePanelOpen}>
        <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-6xl w-[95vw] h-[85vh] p-6 flex flex-col overflow-hidden">
          <DialogTitle className="sr-only">Series Resonance Analysis</DialogTitle>
          <DialogDescription className="sr-only">Detailed audience resonance analysis for your series.</DialogDescription>
          <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
            <SeriesResonancePanel
              series={series}
              onAnalyze={handleAnalyzeResonance}
              onApplyFix={handleApplyResonanceFix}
              savedAnalysis={resonanceAnalysis}
              onSeriesUpdated={refreshSeries}
            />
          </div>
        </DialogContent>
      </Dialog>

    </div>
  )
}

// Sub-components

interface OverviewPanelProps {
  series: any
  sourceSeries?: any
  resonanceAnalysis: SeriesResonanceAnalysis | null
  onRegenerate: (field: string) => void
  isGenerating: boolean
  onAnalyzeResonance?: () => void
  onOpenBibleSync?: () => void
  onNarrationSaved: (narration: SavedSeriesNarration) => void
}

function RegenerateNarrationButton({
  label,
  spinning,
  disabled,
  onClick,
  className,
}: {
  label: string
  spinning: boolean
  disabled: boolean
  onClick: () => void
  className?: string
}) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClick}
            disabled={disabled}
            aria-label="Regenerate narration"
            className={className ?? 'text-gray-400 hover:text-amber-400 hover:bg-amber-500/10 h-9 w-9 p-0'}
          >
            <RefreshCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

const overviewCardClass = 'rounded-xl border border-gray-600 bg-gray-950/40 p-6'
const overviewHeadingClass = 'text-sm font-bold text-white'

function ResonanceScoreBar({ label, score }: { label: string; score?: number }) {
  const color = score != null ? getSeriesGreenlightTier(score).color : undefined
  const width = `${Math.max(0, Math.min(100, score ?? 0))}%`
  return (
    <div className="flex items-center gap-2">
      <span className="w-36 shrink-0 text-xs leading-snug text-gray-300">{label}</span>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-gray-700">
        {score != null ? (
          <motion.div
            className="h-full rounded-full"
            initial={{ width: 0 }}
            animate={{ width }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            style={{ backgroundColor: color }}
          />
        ) : null}
      </div>
      <span className="w-7 shrink-0 text-right text-xs font-bold" style={{ color }}>
        {score ?? ''}
      </span>
    </div>
  )
}

function OverviewPanel({
  series,
  sourceSeries,
  resonanceAnalysis,
  onRegenerate,
  isGenerating,
  onAnalyzeResonance,
  onOpenBibleSync,
  onNarrationSaved,
}: OverviewPanelProps) {
  const tFields = useTranslations('series.fields')
  const tDetail = useTranslations('series.detail')
  const bible = series.productionBible
  const canonicalSeries = sourceSeries ?? series
  const canonicalBible = canonicalSeries.productionBible
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [isSharing, setIsSharing] = useState(false)

  const handleShareBible = async () => {
    setIsSharing(true)
    try {
      const res = await fetch(`/api/series/${series.id}/share`, { method: 'POST' })
      const data = await res.json()
      if (!data.success) throw new Error(data.error)
      setShareUrl(data.url)
      await navigator.clipboard.writeText(data.url)
      toast.success('Share link copied to clipboard')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create share link')
    } finally {
      setIsSharing(false)
    }
  }

  // --- TTS State & Logic ---
  const [voiceSelectorOpen, setVoiceSelectorOpen] = useState(false)
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(DEFAULT_CINEMATIC_NARRATOR.voiceId)
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(DEFAULT_CINEMATIC_NARRATOR.displayName)
  const [audioProfilePrompt, setAudioProfilePrompt] = useState<string>(DEFAULT_CINEMATIC_NARRATOR.profile)
  const {
    isPlaying,
    isGeneratingTTS,
    play: handlePlayAudio,
    regenerate: handleRegenerateNarration,
  } = useSeriesNarrationPlayer({
    seriesId: series.id,
    section: 'overview',
    text: seriesOverviewNarrationText({
      logline: canonicalSeries.logline,
      productionBible: canonicalBible,
    }),
    saved: readOverviewNarration(canonicalSeries.metadata),
    voiceId: selectedVoiceId,
    prompt: audioProfilePrompt,
    onSaved: onNarrationSaved,
  })

  // Initialize with a saved cinematic narrator preset if available
  useEffect(() => {
    try {
      const stored = localStorage.getItem('directorNoteFavorites')
      if (stored) {
        const favs = JSON.parse(stored)
        if (Array.isArray(favs) && favs.length > 0) {
          const preset = getCinematicNarratorPreset(favs[0])
          if (preset) {
            setSelectedVoiceId(preset.voiceId)
            setSelectedVoiceName(preset.displayName)
            setAudioProfilePrompt(preset.profile)
          }
        }
      }
    } catch (e) {
      console.error('Failed to load favorites', e)
    }
  }, [])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Main Overview */}
      <div className="lg:col-span-2 space-y-6">
        {/* Title & Logline */}
        <div className={overviewCardClass}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-lg">Series Overview</h3>
            
            <div className="flex items-center gap-2">
              <div className="flex items-center bg-gray-900/50 rounded-lg border border-gray-700/50 p-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setVoiceSelectorOpen(true)}
                  className="h-7 text-xs px-2 text-gray-400 hover:text-white"
                >
                  <Volume2 className="w-3.5 h-3.5 mr-1.5" />
                  <span className="truncate max-w-[80px]">{selectedVoiceName}</span>
                </Button>
                <div className="w-px h-4 bg-gray-700 mx-1" />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handlePlayAudio()}
                  disabled={isGeneratingTTS}
                  className={`h-7 px-3 text-xs font-medium ${
                    isPlaying 
                      ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30' 
                      : 'text-gray-300 hover:text-white hover:bg-gray-800'
                  }`}
                >
                  {isGeneratingTTS ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isPlaying ? (
                    <>
                      <Square className="w-3.5 h-3.5 mr-1.5 fill-current" /> Stop
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 mr-1.5 fill-current" /> Listen
                    </>
                  )}
                </Button>
              </div>

              <RegenerateNarrationButton
                label="Regenerate narration. Listen replays the saved audio unless the overview has changed."
                spinning={isGeneratingTTS}
                disabled={isGeneratingTTS}
                onClick={() => void handleRegenerateNarration()}
              />
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-amber-400/80 mb-1.5 uppercase tracking-wide">{tFields('logline')}</label>
              <p className="text-gray-200 text-lg leading-relaxed">{bible?.logline || series.logline || 'No logline yet'}</p>
            </div>
            <div className="pt-2 border-t border-gray-700/50">
              <label className="block text-xs font-medium text-gray-500 mb-1.5 uppercase tracking-wide">{tFields('synopsis')}</label>
              <p className="text-gray-300 text-sm whitespace-pre-wrap leading-relaxed">
                {bible?.synopsis || 'No synopsis yet. Generate a storyline to get started.'}
              </p>
            </div>
          </div>
        </div>

        {/* Voice Selector Dialog */}
        <VoiceSelectionDialog
          open={voiceSelectorOpen}
          onOpenChange={setVoiceSelectorOpen}
          provider="google"
          mode="narrator"
          selectedVoiceId={selectedVoiceId}
          onSelectVoice={(id, name, prompt) => {
            setSelectedVoiceId(id)
            setSelectedVoiceName(name)
            if (prompt !== undefined) {
              setAudioProfilePrompt(prompt)
            }
          }}
          characterContext={{
            name: 'Series Narrator',
            role: 'narrator',
            voiceDescription: audioProfilePrompt
          }}
        />

        {/* Setting */}
        <div className={overviewCardClass}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-lg">{tFields('setting')}</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRegenerate('setting')}
              disabled={isGenerating}
              className="text-gray-400 hover:text-green-400 hover:bg-green-500/10"
            >
              <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          <p className="text-gray-300 text-sm leading-relaxed">
            {bible?.setting || 'No setting defined yet.'}
          </p>
          {bible?.timeframe && (
            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-700/50">
              <Clock className="w-4 h-4 text-gray-500" />
              <span className="text-gray-500 text-sm">Timeframe: {bible.timeframe}</span>
            </div>
          )}
        </div>

        {/* Protagonist & Antagonist / Conflict Side-by-Side */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Protagonist */}
          <div className={overviewCardClass}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={overviewHeadingClass}>Protagonist</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRegenerate('protagonist')}
                disabled={isGenerating}
                className="text-gray-400 hover:text-emerald-400 hover:bg-emerald-500/10"
              >
                <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
              </Button>
            </div>
            {bible?.protagonist?.name ? (
              <div className="space-y-2">
                <p className="text-white font-medium text-lg">{bible.protagonist.name}</p>
                <p className="text-gray-300 text-sm leading-relaxed">{bible.protagonist.goal}</p>
                {bible.protagonist.flaw ? (
                  <p className="text-xs text-gray-400 pt-2 border-t border-gray-800">
                    <span className="text-gray-500 font-medium">Flaw:</span> {bible.protagonist.flaw}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-gray-500 text-sm">No protagonist defined yet.</p>
            )}
          </div>

          {/* Antagonist / Conflict */}
          <div className={overviewCardClass}>
            <div className="flex items-center justify-between mb-4">
              <h3 className={overviewHeadingClass}>Antagonist / Conflict</h3>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRegenerate('antagonist')}
                disabled={isGenerating}
                className="text-gray-400 hover:text-red-400 hover:bg-red-500/10"
              >
                <RefreshCw className={`w-4 h-4 ${isGenerating ? 'animate-spin' : ''}`} />
              </Button>
            </div>
            {bible?.antagonistConflict?.description ? (
              <div className="space-y-3">
                <span className="inline-block text-xs px-2.5 py-1 rounded-full bg-red-500/20 text-red-400 font-medium capitalize">
                  {bible.antagonistConflict.type}
                </span>
                <p className="text-gray-300 text-sm leading-relaxed">{bible.antagonistConflict.description}</p>
              </div>
            ) : (
              <p className="text-gray-500 text-sm">No antagonist/conflict defined yet.</p>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <div className={overviewCardClass}>
          <div className="flex items-center justify-between mb-4">
            <h3 className={overviewHeadingClass}>{tDetail('resonance')}</h3>
            {onAnalyzeResonance ? (
              <Button
                variant="outline"
                size="sm"
                onClick={onAnalyzeResonance}
                className="h-7 px-2.5 text-xs border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10"
              >
                {resonanceAnalysis?.greenlightScore?.score ? 'Open Analysis' : 'Analyze Season'}
              </Button>
            ) : null}
          </div>
          <div className="space-y-2.5">
            <ResonanceScoreBar
              label="Target Audience Resonance"
              score={resonanceAnalysis?.greenlightScore?.score}
            />
            {OVERVIEW_AR_AXES.map((axisId) => {
              const axis = resonanceAnalysis?.axes?.find((item) => item.id === axisId)
              return (
                <ResonanceScoreBar
                  key={axisId}
                  label={axisDisplayLabel(axisId)}
                  score={axis?.score}
                />
              )
            })}
          </div>
        </div>

        <div className={overviewCardClass}>
          <h3 className={`mb-4 ${overviewHeadingClass}`}>Episode Progress</h3>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-400">Episodes</span>
              <span className="text-white font-medium">{series.episodeCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">In Progress</span>
              <span className="text-amber-300 font-medium">{series.startedCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Completed</span>
              <span className="text-emerald-300 font-medium">{series.completedCount}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-gray-800">
              <span className="text-gray-400">Characters</span>
              <span className="text-white">{bible?.characters?.length || 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Locations</span>
              <span className="text-white">{bible?.locations?.length || 0}</span>
            </div>
          </div>
        </div>

        {onOpenBibleSync ? (
          <div className={overviewCardClass}>
            <h3 className={`mb-2 ${overviewHeadingClass}`}>Series Bible Sync</h3>
            <p className="text-sm text-gray-400 mb-4">
              Production-authored assets and storylines push up to the Series Bible through Review
              Updates. Approve diffs before they merge into the shared library.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenBibleSync}
              className="w-full border-white/15 text-gray-200 hover:bg-white/5"
            >
              Open Review Updates
            </Button>
          </div>
        ) : null}

        <div className={overviewCardClass}>
          <h3 className={`mb-2 ${overviewHeadingClass}`}>Share Series Room</h3>
          <p className="text-sm text-gray-400 mb-4">
            Create a read-only link for collaborators or stakeholders.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={isSharing}
            onClick={handleShareBible}
            className="w-full border-gray-600"
          >
            {isSharing ? 'Creating…' : shareUrl ? 'Copy link again' : 'Create share link'}
          </Button>
        </div>
      </div>
    </div>
  )
}

interface EpisodesPanelProps {
  episodes: EpisodeBlueprintResponse[]
  sourceEpisodes?: EpisodeBlueprintResponse[]
  seriesId: string
  bible?: SeriesProductionBible | null
  onStartEpisode: (episodeId: string) => void
  onSelectEpisode: (episodeId: string | null) => void
  onAddMoreEpisodes: (options?: AddEpisodesRequest) => Promise<any> | void
  onUpdateSeason?: (
    seasonNumber: number,
    patch: Partial<Pick<SeriesSeason, 'title' | 'storylineMode' | 'seasonArc'>>
  ) => Promise<void> | void
  selectedEpisodeId: string | null
  isStarting: boolean
  isAddingEpisodes: boolean
  onEditEpisode?: (episodeNumber: number) => void
  onReshapeEpisode?: (episodeNumber: number, instruction: string) => void
  userId?: string | null
  isDirecting?: boolean
  onConnected?: () => Promise<unknown> | void
  narrationMetadata?: Record<string, any> | null
  onNarrationSaved: (episodeId: string, narration: SavedSeriesNarration) => void
}

type EpisodeStatusFilter = 'all' | 'blueprint' | 'in_progress' | 'completed'
type EpisodeSort = 'episode' | 'status'
const NEW_SEASON_EPISODE_OPTIONS = [3, 5, 8, 10, 12]

function EpisodesPanel({
  episodes,
  sourceEpisodes,
  seriesId,
  bible,
  onStartEpisode,
  onSelectEpisode,
  onAddMoreEpisodes,
  onUpdateSeason,
  selectedEpisodeId,
  isStarting,
  isAddingEpisodes,
  onEditEpisode,
  onReshapeEpisode,
  userId,
  isDirecting = false,
  onConnected,
  narrationMetadata,
  onNarrationSaved,
}: EpisodesPanelProps) {
  const tFields = useTranslations('series.fields')
  const [statusFilter, setStatusFilter] = useState<EpisodeStatusFilter>('all')
  const [connectEpisodeId, setConnectEpisodeId] = useState<string | null>(null)
  const [connectProjects, setConnectProjects] = useState<Array<{ id: string; title: string; preferred: boolean }>>([])
  const [isLoadingProjects, setIsLoadingProjects] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)
  const [sortBy, setSortBy] = useState<EpisodeSort>('episode')
  const [episodeDirection, setEpisodeDirection] = useState('')
  const [selectedSeasonFilter, setSelectedSeasonFilter] = useState<number | 'all'>(1)
  const [isNewSeasonDialogOpen, setIsNewSeasonDialogOpen] = useState(false)
  const [newSeasonTitle, setNewSeasonTitle] = useState('')
  const [newSeasonEpisodeCount, setNewSeasonEpisodeCount] = useState<number>(10)
  const [newSeasonMode, setNewSeasonMode] = useState<SeriesStorylineMode>('serialized')
  const [newSeasonArc, setNewSeasonArc] = useState('')
  const [isUpdatingSeasonMode, setIsUpdatingSeasonMode] = useState(false)

  const seasons = useMemo(
    () => ensureSeasons(bible ?? null, episodes, narrationMetadata),
    [bible, episodes, narrationMetadata]
  )

  // Keep selectedSeasonFilter valid when seasons load or change
  useEffect(() => {
    if (seasons.length === 0) return
    if (selectedSeasonFilter !== 'all' && !seasons.some((s) => s.number === selectedSeasonFilter)) {
      setSelectedSeasonFilter(seasons[0].number)
    }
  }, [seasons, selectedSeasonFilter])

  const activeSeason: SeriesSeason | undefined = useMemo(() => {
    if (selectedSeasonFilter === 'all') return undefined
    return seasons.find((s) => s.number === selectedSeasonFilter) ?? seasons[0]
  }, [seasons, selectedSeasonFilter])

  const continueEpisode = useMemo(
    () => episodes.find((ep) => ep.status === 'in_progress' && ep.projectId),
    [episodes]
  )

  const filteredEpisodes = useMemo(() => {
    let list = [...episodes]
    if (selectedSeasonFilter !== 'all' && activeSeason) {
      list = list.filter((ep) => activeSeason.episodeNumbers.includes(ep.episodeNumber))
    }
    if (statusFilter !== 'all') {
      list = list.filter((ep) => ep.status === statusFilter)
    }
    if (sortBy === 'episode') {
      list.sort((a, b) => a.episodeNumber - b.episodeNumber)
    } else {
      const order = { in_progress: 0, blueprint: 1, completed: 2 }
      list.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9))
    }
    return list
  }, [episodes, selectedSeasonFilter, activeSeason, statusFilter, sortBy])

  const seasonGroups = useMemo(() => {
    const visibleSeasons =
      selectedSeasonFilter === 'all'
        ? seasons
        : seasons.filter((s) => s.number === selectedSeasonFilter)
    const grouped = groupEpisodesBySeason(filteredEpisodes, visibleSeasons)
    return grouped.filter((g) => g.episodes.length > 0)
  }, [seasons, selectedSeasonFilter, filteredEpisodes])

  const selectedEpisode = episodes.find(ep => ep.id === selectedEpisodeId)
  const canonicalSelectedEpisode = (sourceEpisodes ?? episodes).find(
    (ep) => ep.id === selectedEpisodeId
  )
  const selectedEpisodeNeighbors = useMemo(
    () =>
      selectedEpisode
        ? getSeasonEpisodeNeighbors(episodes, seasons, selectedEpisode.episodeNumber)
        : undefined,
    [episodes, seasons, selectedEpisode]
  )
  const selectedEpisodeMode = resolveSeriesStorylineMode(
    bible,
    narrationMetadata,
    selectedEpisodeNeighbors?.season
  )
  const canAddMore = true

  const openNewSeasonDialog = () => {
    const nextNum = seasons.length > 0 ? Math.max(...seasons.map((s) => s.number)) + 1 : 1
    const defaultMode = resolveSeriesStorylineMode(bible, narrationMetadata, seasons[seasons.length - 1])
    setNewSeasonTitle(`Season ${nextNum}`)
    setNewSeasonMode(defaultMode)
    setNewSeasonEpisodeCount(10)
    setNewSeasonArc('')
    setIsNewSeasonDialogOpen(true)
  }

  const handleCreateNewSeason = async () => {
    setIsNewSeasonDialogOpen(false)
    const result = await onAddMoreEpisodes({
      newSeason: true,
      count: newSeasonEpisodeCount,
      seasonTitle: newSeasonTitle.trim() || undefined,
      storylineMode: newSeasonMode,
      seasonArc: newSeasonArc.trim() || undefined,
    })
    if (result?.season?.number) {
      setSelectedSeasonFilter(result.season.number)
      const firstNew = result.newEpisodes?.[0]
      if (firstNew?.id) {
        onSelectEpisode(firstNew.id)
      }
    }
  }

  const handleToggleActiveSeasonMode = async () => {
    if (!activeSeason || !onUpdateSeason) return
    const currentMode = resolveSeriesStorylineMode(bible, narrationMetadata, activeSeason)
    const nextMode: SeriesStorylineMode = currentMode === 'serialized' ? 'episodic' : 'serialized'
    setIsUpdatingSeasonMode(true)
    try {
      await onUpdateSeason(activeSeason.number, { storylineMode: nextMode })
    } finally {
      setIsUpdatingSeasonMode(false)
    }
  }

  // --- TTS State & Logic ---
  const [voiceSelectorOpen, setVoiceSelectorOpen] = useState(false)
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(DEFAULT_CINEMATIC_NARRATOR.voiceId)
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(DEFAULT_CINEMATIC_NARRATOR.displayName)
  const [audioProfilePrompt, setAudioProfilePrompt] = useState<string>(DEFAULT_CINEMATIC_NARRATOR.profile)
  const {
    isPlaying,
    isGeneratingTTS,
    play: handlePlayAudio,
    regenerate: handleRegenerateNarration,
  } = useSeriesNarrationPlayer({
    seriesId,
    section: 'episode',
    episodeId: selectedEpisode?.id,
    text: seriesEpisodeNarrationText(canonicalSelectedEpisode ?? selectedEpisode),
    saved: selectedEpisode ? readEpisodeNarration(narrationMetadata, selectedEpisode.id) : null,
    voiceId: selectedVoiceId,
    prompt: audioProfilePrompt,
    resetKey: selectedEpisodeId ?? undefined,
    onSaved: (narration, savedEpisodeId) => {
      if (savedEpisodeId) onNarrationSaved(savedEpisodeId, narration)
    },
  })

  // Initialize with a saved cinematic narrator preset if available
  useEffect(() => {
    try {
      const stored = localStorage.getItem('directorNoteFavorites')
      if (stored) {
        const favs = JSON.parse(stored)
        if (Array.isArray(favs) && favs.length > 0) {
          const preset = getCinematicNarratorPreset(favs[0])
          if (preset) {
            setSelectedVoiceId(preset.voiceId)
            setSelectedVoiceName(preset.displayName)
            setAudioProfilePrompt(preset.profile)
          }
        }
      }
    } catch (e) {
      console.error('Failed to load favorites', e)
    }
  }, [])

  const openConnect = async (episodeId: string) => {
    if (!userId) {
      toast.error('Sign in to connect a project')
      return
    }
    setConnectEpisodeId(episodeId)
    setIsLoadingProjects(true)
    try {
      const response = await fetch(
        `/api/series/${seriesId}/episodes/${episodeId}/link?userId=${encodeURIComponent(userId)}`
      )
      const data = await response.json()
      if (!data.success) throw new Error(data.error || 'Failed to list projects')
      setConnectProjects(data.projects || [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to list projects')
      setConnectEpisodeId(null)
    } finally {
      setIsLoadingProjects(false)
    }
  }

  const connectProject = async (projectId: string) => {
    if (!userId || !connectEpisodeId) return
    setIsConnecting(true)
    try {
      const response = await fetch(`/api/series/${seriesId}/episodes/${connectEpisodeId}/link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, projectId }),
      })
      const data = await response.json()
      if (!data.success) throw new Error(data.error || 'Failed to connect project')
      toast.success('Connected the project to this episode')
      setConnectEpisodeId(null)
      await onConnected?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to connect project')
    } finally {
      setIsConnecting(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Season Switcher Bar & Active Season Arc Overview */}
      {seasons.length > 0 && (
        <div className="rounded-xl border border-gray-700/80 bg-gray-800/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {seasons.map((season) => {
                const mode = resolveSeriesStorylineMode(bible, narrationMetadata, season)
                const isActive = selectedSeasonFilter === season.number
                return (
                  <button
                    key={season.id}
                    type="button"
                    onClick={() => {
                      setSelectedSeasonFilter(season.number)
                      const firstInSeason = episodes.find((ep) =>
                        season.episodeNumbers.includes(ep.episodeNumber)
                      )
                      if (firstInSeason && (!selectedEpisode || !season.episodeNumbers.includes(selectedEpisode.episodeNumber))) {
                        onSelectEpisode(firstInSeason.id)
                      }
                    }}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      isActive
                        ? 'border-purple-500/60 bg-purple-500/15 text-white'
                        : 'border-gray-700 bg-gray-900/70 text-gray-300 hover:border-gray-600 hover:text-white'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        mode === 'serialized' ? 'bg-purple-400' : 'bg-cyan-400'
                      }`}
                    />
                    <span>{season.title}</span>
                    <span className="text-[11px] text-gray-400">
                      ({season.episodeNumbers.length})
                    </span>
                  </button>
                )
              })}
              {seasons.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedSeasonFilter('all')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                    selectedSeasonFilter === 'all'
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                      : 'border-gray-700 bg-gray-900/70 text-gray-400 hover:text-white'
                  }`}
                >
                  All Seasons ({episodes.length})
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openNewSeasonDialog}
                disabled={isAddingEpisodes}
                className="h-8 border-purple-500/40 bg-purple-500/10 text-purple-200 hover:bg-purple-500/20 text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                New Season
              </Button>
            </div>
          </div>

          {activeSeason && (() => {
            const activeMode = resolveSeriesStorylineMode(bible, narrationMetadata, activeSeason)
            return (
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 pt-2 border-t border-gray-700/60">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{activeSeason.title}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                        activeMode === 'serialized'
                          ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                          : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      <GitBranch className="w-3 h-3" />
                      {activeMode === 'serialized' ? 'Season-Long Storyline' : 'Episodic'}
                    </span>
                    <span className="text-xs text-gray-400">
                      {activeSeason.episodeNumbers.length}
                      {activeSeason.plannedEpisodeCount &&
                      activeSeason.plannedEpisodeCount > activeSeason.episodeNumbers.length
                        ? ` / ${activeSeason.plannedEpisodeCount}`
                        : ''}{' '}
                      episodes
                    </span>
                  </div>
                  {activeSeason.seasonArc ? (
                    <p className="text-xs text-gray-300 leading-relaxed line-clamp-3">
                      {activeSeason.seasonArc}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-500">
                      {activeMode === 'serialized'
                        ? 'Episodes in this season unfold as one continuous storyline — each episode picks up from the prior cliffhanger.'
                        : 'Episodes in this season resolve standalone stories within the shared series world.'}
                    </p>
                  )}
                </div>

                {onUpdateSeason && (
                  <button
                    type="button"
                    disabled={isUpdatingSeasonMode}
                    onClick={() => void handleToggleActiveSeasonMode()}
                    className="shrink-0 self-start rounded-lg border border-gray-700 bg-gray-900/70 px-2.5 py-1.5 text-[11px] font-medium text-gray-300 hover:border-gray-600 hover:text-white disabled:opacity-50"
                    title="Change how future episodes and Episode Blueprints treat cross-episode continuity in this season"
                  >
                    {isUpdatingSeasonMode
                      ? 'Saving...'
                      : activeMode === 'serialized'
                        ? 'Switch to Episodic'
                        : 'Switch to Season-Long'}
                  </button>
                )}
              </div>
            )
          })()}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Episode List */}
      <div className="lg:col-span-1 bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
        <div className="p-4 border-b border-gray-700">
          <div className="flex items-center justify-between mb-1">
            <h3 className="font-semibold">
              {activeSeason ? `${activeSeason.title} Episodes` : 'Episode Blueprints'}
            </h3>
            <span className="text-xs text-gray-500">{filteredEpisodes.length}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-3 mb-2">
            {(['all', 'blueprint', 'in_progress', 'completed'] as EpisodeStatusFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`text-xs px-2 py-1 rounded-full capitalize ${
                  statusFilter === f
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'bg-gray-900 text-gray-500 border border-gray-700'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as EpisodeSort)}>
            <SelectTrigger className="h-8 bg-gray-900 border-gray-700 text-xs mb-2">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-gray-900 border-gray-700">
              <SelectItem value="episode">Sort: Episode #</SelectItem>
              <SelectItem value="status">Sort: Status</SelectItem>
            </SelectContent>
          </Select>
          {canAddMore && (
            <Button
              onClick={() =>
                void onAddMoreEpisodes({
                  count: 5,
                  seasonNumber: activeSeason?.number,
                })
              }
              disabled={isAddingEpisodes}
              size="sm"
              className="w-full mt-1 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-700 hover:to-blue-700"
            >
              {isAddingEpisodes ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Generating...</>
              ) : (
                <>
                  <Plus className="w-4 h-4 mr-2" />
                  {activeSeason ? `Add 5 Episodes to ${activeSeason.title}` : 'Add 5 More Episodes'}
                </>
              )}
            </Button>
          )}
        </div>
        <div className="max-h-[600px] overflow-y-auto">
          {continueEpisode && continueEpisode.id !== selectedEpisodeId ? (
            <button
              type="button"
              onClick={() => onSelectEpisode(continueEpisode.id)}
              className="w-full p-3 text-left border-b border-blue-900/50 bg-blue-950/20 hover:bg-blue-950/40"
            >
              <p className="text-xs text-blue-400 font-medium">Continue where you left off</p>
              <p className="text-sm text-white truncate">
                {formatSeasonEpisodeCode(continueEpisode, seasons)}: {continueEpisode.title}
              </p>
            </button>
          ) : null}
          {seasonGroups.map(({ season, episodes: seasonEps }) => (
            <div key={season.id}>
              {seasonGroups.length > 1 ? (
                <div className="px-4 py-2 bg-gray-900/80 border-b border-gray-700 flex items-center justify-between">
                  <p className="text-xs font-medium text-purple-300">{season.title}</p>
                  <span className="text-[10px] text-gray-500">
                    {resolveSeriesStorylineMode(bible, narrationMetadata, season) === 'serialized'
                      ? 'Season-Long'
                      : 'Episodic'}
                  </span>
                </div>
              ) : null}
              {seasonEps.map((ep) => {
                const drift = getEpisodeDriftWarnings(ep, bible ?? null)
                const epCode = formatSeasonEpisodeCode(ep, seasons)
                return (
                  <button
                    key={ep.id}
                    onClick={() => onSelectEpisode(ep.id)}
                    className={`w-full p-4 text-left border-b border-slate-800 hover:bg-slate-800/70 transition-colors ${
                      selectedEpisodeId === ep.id ? 'bg-slate-800/90 border-l-2 border-l-amber-400' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono font-semibold text-amber-300/90 w-11 shrink-0">
                        {epCode}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">{ep.title}</p>
                        <p className="text-xs text-gray-500 truncate">{ep.logline}</p>
                        {ep.seasonArcRole ? (
                          <p className="text-[10px] text-purple-300/80 truncate mt-0.5">
                            {ep.seasonArcRole}
                          </p>
                        ) : null}
                      </div>
                      {drift.length > 0 ? (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-flex shrink-0" aria-label={drift.join('; ')}>
                                <AlertTriangle className="h-4 w-4 text-orange-400" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{drift.join('; ')}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      ) : null}
                      <EpisodeStatusBadge status={ep.status} />
                    </div>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Episode Detail */}
      <div className="lg:col-span-2">
        {selectedEpisode ? (
          <div className="bg-slate-900/70 rounded-xl border border-slate-700/60 p-6">
            <div className="flex items-start justify-between mb-6 gap-4">
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="text-xs font-mono font-semibold text-amber-400">
                    {formatSeasonEpisodeCode(selectedEpisode, seasons)}
                  </span>
                  {selectedEpisodeNeighbors && (
                    <span className="text-xs text-gray-400">
                      {selectedEpisodeNeighbors.season?.title || `Season ${selectedEpisodeNeighbors.seasonNumber}`}
                      {' · '}Part {selectedEpisodeNeighbors.episodeInSeason} of {selectedEpisodeNeighbors.totalInSeason}
                    </span>
                  )}
                  <EpisodeStatusBadge status={selectedEpisode.status} />
                  {selectedEpisode.seasonArcRole && (
                    <span className="rounded-full border border-purple-500/35 bg-purple-500/15 px-2.5 py-0.5 text-[11px] font-medium text-purple-200">
                      {selectedEpisode.seasonArcRole}
                    </span>
                  )}
                  {onEditEpisode && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-gray-500 hover:text-white ml-1"
                      onClick={() => onEditEpisode(selectedEpisode.episodeNumber)}
                      title="Edit Episode"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
                <h2 className="text-2xl font-bold text-white">{selectedEpisode.title}</h2>
                <p className="text-gray-400 mt-2">{selectedEpisode.logline}</p>
              </div>
              
              <div className="flex flex-col items-end gap-3 shrink-0">
                {selectedEpisode.status === 'blueprint' && !selectedEpisode.projectId && (
                  <Button
                    variant="ready"
                    onClick={() => onStartEpisode(selectedEpisode.id)}
                    disabled={isStarting}
                  >
                    {isStarting ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4 mr-2" />
                    )}
                    Open Blueprint Room
                  </Button>
                )}
                {!selectedEpisode.projectId && (
                  <Button
                    variant="outline"
                    onClick={() => void openConnect(selectedEpisode.id)}
                  >
                    <Link2 className="w-4 h-4 mr-2" />
                    Connect existing project
                  </Button>
                )}
                {selectedEpisode.projectId && (
                  <Link href={`/dashboard/studio/${selectedEpisode.projectId}?primeBlueprint=true`}>
                    <Button variant="primary">
                      Continue in Blueprint Room
                      <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  </Link>
                )}

                {/* TTS Controls */}
                <div className="flex items-center gap-2 mt-2 self-end">
                  <div className="flex items-center bg-gray-900/50 rounded-lg border border-gray-700/50 p-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setVoiceSelectorOpen(true)}
                      className="h-7 text-xs px-2 text-gray-400 hover:text-white"
                    >
                      <Volume2 className="w-3.5 h-3.5 mr-1.5" />
                      <span className="truncate max-w-[80px]">{selectedVoiceName}</span>
                    </Button>
                    <div className="w-px h-4 bg-gray-700 mx-1" />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handlePlayAudio()}
                      disabled={isGeneratingTTS}
                      className={`h-7 px-3 text-xs font-medium ${
                        isPlaying 
                          ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30' 
                          : 'text-gray-300 hover:text-white hover:bg-gray-800'
                      }`}
                    >
                      {isGeneratingTTS ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isPlaying ? (
                        <>
                          <Square className="w-3.5 h-3.5 mr-1.5 fill-current" /> Stop
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 mr-1.5 fill-current" /> Listen
                        </>
                      )}
                    </Button>
                  </div>
                  <RegenerateNarrationButton
                    label="Regenerate narration. Listen replays the saved audio unless this episode text has changed."
                    spinning={isGeneratingTTS}
                    disabled={isGeneratingTTS}
                    onClick={() => void handleRegenerateNarration()}
                    className="text-gray-400 hover:text-amber-400 hover:bg-amber-500/10 h-7 w-7 p-0"
                  />
                </div>
              </div>
            </div>

            {(() => {
              const drift = getEpisodeDriftWarnings(selectedEpisode, bible ?? null)
              if (drift.length === 0) return null
              return (
                <div className="mb-6 rounded-xl border border-orange-500/30 bg-orange-500/10 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                      <div className="space-y-1">
                        {drift.map((warning) => (
                          <p key={warning} className="text-sm text-orange-100">{warning}</p>
                        ))}
                      </div>
                    </div>
                    {onReshapeEpisode ? (
                      <Button
                        size="sm"
                        disabled={isDirecting}
                        onClick={() => onReshapeEpisode(selectedEpisode.episodeNumber, UPDATE_EPISODE_CAST_INSTRUCTION)}
                        className="shrink-0 bg-orange-500 text-gray-950 hover:bg-orange-400"
                      >
                        {isDirecting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Update cast
                      </Button>
                    ) : null}
                  </div>
                </div>
              )
            })()}

            {/* Serialized Pickup Bridge from Previous Episode */}
            {(selectedEpisode.previousEpisodeRecap ||
              (selectedEpisodeMode === 'serialized' && selectedEpisodeNeighbors?.previousEpisode?.episodeHook)) && (
              <div className="mb-5 rounded-xl border border-purple-500/30 bg-purple-500/10 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-purple-200">
                    Continues From Previous Episode
                  </span>
                  {selectedEpisodeNeighbors?.previousEpisode && (
                    <button
                      type="button"
                      onClick={() => onSelectEpisode(selectedEpisodeNeighbors.previousEpisode!.id)}
                      className="text-[11px] text-purple-300 hover:text-white underline underline-offset-2"
                    >
                      View {formatSeasonEpisodeCode(selectedEpisodeNeighbors.previousEpisode, seasons)}
                    </button>
                  )}
                </div>
                <p className="text-xs text-purple-100/90 leading-relaxed">
                  {selectedEpisode.previousEpisodeRecap ||
                    selectedEpisodeNeighbors?.previousEpisode?.episodeHook}
                </p>
              </div>
            )}

            {/* Synopsis */}
            <div className="mb-6">
              <h4 className="text-sm font-medium text-gray-400 mb-2">{tFields('synopsis')}</h4>
              <p className="text-gray-300 text-sm">{selectedEpisode.synopsis}</p>
            </div>

            {/* Next Episode Handoff / Cliffhanger */}
            {selectedEpisode.episodeHook && (
              <div className="mb-6 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-cyan-200">
                    {selectedEpisodeNeighbors?.nextEpisode
                      ? 'Next Episode Handoff / Cliffhanger'
                      : 'Season Finale Hook'}
                  </span>
                  {selectedEpisodeNeighbors?.nextEpisode && (
                    <button
                      type="button"
                      onClick={() => onSelectEpisode(selectedEpisodeNeighbors.nextEpisode!.id)}
                      className="text-[11px] text-cyan-300 hover:text-white underline underline-offset-2"
                    >
                      Go to {formatSeasonEpisodeCode(selectedEpisodeNeighbors.nextEpisode, seasons)}
                    </button>
                  )}
                </div>
                <p className="text-xs text-cyan-100/90 leading-relaxed">
                  {selectedEpisode.episodeHook}
                </p>
              </div>
            )}

            {onReshapeEpisode ? (
              <div className="mb-6 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                <h4 className="text-sm font-medium text-amber-300 mb-2 flex items-center gap-2">
                  <Mic className="w-4 h-4" />
                  Direct this episode
                </h4>
                <div className="flex gap-2">
                  <div className="min-w-0 flex-1">
                    <DictationTextarea
                      value={episodeDirection}
                      onChange={setEpisodeDirection}
                      placeholder="e.g., Raise the stakes in the climax and deepen the B-story…"
                      rows={3}
                      className="bg-gray-900 border-gray-700 text-sm min-h-[72px]"
                    />
                  </div>
                  <Button
                    disabled={!episodeDirection.trim()}
                    onClick={() => {
                      onReshapeEpisode?.(selectedEpisode.episodeNumber, episodeDirection.trim())
                      setEpisodeDirection('')
                    }}
                    className="shrink-0 self-end bg-amber-600 hover:bg-amber-700"
                  >
                    Apply
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Story Beats */}
            {selectedEpisode.beats?.length > 0 && (
              <div className="mb-6">
                <h4 className="text-sm font-medium text-gray-400 mb-3">Story Beats</h4>
                <div className="space-y-2">
                  {selectedEpisode.beats.map((beat, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 p-3 bg-gray-750 rounded-lg"
                    >
                      <span className="text-xs font-medium text-gray-500 bg-gray-700 px-2 py-1 rounded">
                        Act {beat.act}
                      </span>
                      <div>
                        <p className="text-sm font-medium text-white">{beat.title}</p>
                        <p className="text-xs text-gray-400 mt-1">{beat.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Episode Characters */}
            {selectedEpisode.characters?.length > 0 && (
              <div>
                <h4 className="text-sm font-medium text-gray-400 mb-3">Featured Characters</h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {selectedEpisode.characters.map((char, i) => {
                    const featured = resolveFeaturedCharacter(char, bible?.characters)
                    return (
                      <div
                        key={char.characterId || i}
                        className="rounded-lg border border-gray-700 bg-gray-800/80 px-3 py-2"
                      >
                        <p className="text-sm font-medium text-white">{featured.name}</p>
                        <p className="text-xs capitalize text-amber-200/80">{featured.role}</p>
                        {featured.description ? (
                          <p className="mt-1 text-xs leading-relaxed text-gray-400">{featured.description}</p>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-gray-800 rounded-xl border border-gray-700 p-12 text-center">
            <Film className="w-12 h-12 text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-400 mb-2">Select an Episode</h3>
            <p className="text-gray-500 text-sm">Click on an episode to view its details and beats.</p>
          </div>
        )}

        <Dialog open={Boolean(connectEpisodeId)} onOpenChange={(open) => { if (!open) setConnectEpisodeId(null) }}>
          <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-md">
            <DialogHeader>
              <DialogTitle>Connect existing project</DialogTitle>
              <DialogDescription className="text-gray-400">
                The project title and description are updated from this episode blueprint. Its reference library is connected to the series cast instead of copied.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {isLoadingProjects ? (
                <div className="flex items-center gap-2 text-sm text-gray-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading projects
                </div>
              ) : connectProjects.length === 0 ? (
                <p className="text-sm text-gray-400">No available projects to connect.</p>
              ) : (
                connectProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    disabled={isConnecting}
                    onClick={() => void connectProject(project.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-left hover:border-amber-500/40 disabled:opacity-60"
                  >
                    <span className="truncate text-sm text-white">{project.title}</span>
                    {project.preferred ? (
                      <span className="shrink-0 text-xs text-amber-300">This series</span>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Voice Selector Dialog */}
        <VoiceSelectionDialog
          open={voiceSelectorOpen}
          onOpenChange={setVoiceSelectorOpen}
          provider="google"
          mode="narrator"
          selectedVoiceId={selectedVoiceId}
          onSelectVoice={(id, name, prompt) => {
            setSelectedVoiceId(id)
            setSelectedVoiceName(name)
            if (prompt !== undefined) {
              setAudioProfilePrompt(prompt)
            }
          }}
          characterContext={{
            name: 'Series Narrator',
            role: 'narrator',
            voiceDescription: audioProfilePrompt
          }}
        />

        {/* New Season Dialog */}
        <Dialog open={isNewSeasonDialogOpen} onOpenChange={setIsNewSeasonDialogOpen}>
          <DialogContent className="bg-gray-900 border-gray-700 text-white max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg">Launch New Season</DialogTitle>
              <DialogDescription className="text-gray-400 text-sm">
                Plan and generate a new season with its own master arc, episode count, and storyline structure.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 pt-2">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Season Title
                </label>
                <Input
                  value={newSeasonTitle}
                  onChange={(e) => setNewSeasonTitle(e.target.value)}
                  placeholder="e.g., Season 2: Aftermath"
                  className="bg-gray-800 border-gray-700 text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Storyline Structure
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewSeasonMode('serialized')}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      newSeasonMode === 'serialized'
                        ? 'border-purple-500/60 bg-purple-500/15'
                        : 'border-gray-700 bg-gray-800/60 hover:border-gray-600'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">Season-Long Storyline</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      One continuous arc across every episode
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewSeasonMode('episodic')}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      newSeasonMode === 'episodic'
                        ? 'border-cyan-500/60 bg-cyan-500/15'
                        : 'border-gray-700 bg-gray-800/60 hover:border-gray-600'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">Episodic</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Standalone episode plots in the shared world
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Season Length
                </label>
                <div className="inline-flex items-center gap-1 rounded-lg bg-gray-950 p-1 border border-gray-800">
                  {NEW_SEASON_EPISODE_OPTIONS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setNewSeasonEpisodeCount(count)}
                      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                        newSeasonEpisodeCount === count
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      {count} eps
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Season Arc Direction <span className="text-gray-500 font-normal">(optional)</span>
                </label>
                <DictationTextarea
                  value={newSeasonArc}
                  onChange={setNewSeasonArc}
                  placeholder="Describe the overarching conflict, stakes, or direction for this new season..."
                  rows={3}
                  className="bg-gray-800 border-gray-700 text-sm text-white min-h-[84px]"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => setIsNewSeasonDialogOpen(false)}
                className="border-gray-600"
              >
                Cancel
              </Button>
              <Button
                onClick={() => void handleCreateNewSeason()}
                disabled={isAddingEpisodes}
                className="bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700"
              >
                {isAddingEpisodes ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  `Generate ${newSeasonTitle || 'Season'} (${newSeasonEpisodeCount} eps)`
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      </div>
    </div>
  )
}

function EpisodeStatusBadge({ status }: { status: string }) {
  const styles = {
    blueprint: { bg: 'bg-cyan-500/15 border border-cyan-500/30', text: 'text-cyan-300' },
    in_progress: { bg: 'bg-amber-500/15 border border-amber-500/30', text: 'text-amber-300' },
    completed: { bg: 'bg-emerald-500/15 border border-emerald-500/30', text: 'text-emerald-300' }
  }
  const style = styles[status as keyof typeof styles] || styles.blueprint

  return (
    <span className={`text-xs px-2 py-0.5 rounded-full capitalize ${style.bg} ${style.text}`}>
      {status.replace('_', ' ')}
    </span>
  )
}

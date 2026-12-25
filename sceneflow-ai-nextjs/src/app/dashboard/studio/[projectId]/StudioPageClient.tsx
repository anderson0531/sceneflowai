'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { Button } from "@/components/ui/Button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/Input";
import { DownloadIcon, Edit, Settings, BarChart3, ChevronRight, Check, HelpCircle, Sparkles, PanelRight, PanelRightClose, RefreshCw, Wand2, Clapperboard, Calculator } from "lucide-react";
import { useShallow } from 'zustand/react/shallow';
import { useGuideStore } from "@/store/useGuideStore";
import {
  extractBeatIllustrationsMap,
  mergeBeatIllustrationsIntoBeats,
} from '@/lib/blueprint/mergeBeatIllustrations';
import {
  BEAT_ILLUSTRATION_CONCURRENCY,
  collectBeatIndicesToIllustrate,
  runBeatIllustrationQueue,
  type BeatIllustrationProgress,
} from '@/lib/blueprint/beatIllustrationQueue';
import { resolveBaselineRuntimeMinutes } from '@/lib/treatment/duration';
import { useStore } from '@/store/useStore'
import { useCueStore } from "@/store/useCueStore";
import { useEnhancedStore } from '@/store/enhancedStore';
import { isDemoProjectId } from '@/lib/demo/demoProjectIds';
import dynamic from 'next/dynamic';
import { cn } from "@/lib/utils";
import { resolveCreatorName } from '@/lib/user/displayName';
import { BlueprintReimaginDialog } from '@/components/blueprint/BlueprintReimaginDialog'
import {
  resolveContentIntentFromMetadata,
  defaultFormatForIntent,
} from '@/lib/content/contentIntent'
import { TreatmentHeroImage } from '@/components/treatment/TreatmentHeroImage'
import { HeroImagePromptBuilder } from '@/components/treatment/HeroImagePromptBuilder'
import { ImageEditModal } from '@/components/vision/ImageEditModal'
import { SidePanelTabs } from '@/components/blueprint/SidePanelTabs'
import BlueprintRefineDialog from '@/components/blueprint/BlueprintRefineDialog'
import type {
  AudienceDefinition,
  BlueprintAudienceRecommendation,
  PersistedBlueprintAudienceResonance,
  AudienceIntent,
} from '@/lib/types/audienceResonance'
import type { OpenBlueprintRefineOptions } from '@/lib/blueprint/openBlueprintRefine'
import {
  createBlueprintShare,
  fetchActiveBlueprintShare,
} from '@/lib/blueprint/createBlueprintShare'
import { resolveBlueprintHeroImageUrl } from '@/lib/blueprint/resolveBlueprintHeroImage'
import { uploadAssetViaAPI } from '@/lib/vision/uploads'
import { resolveLoadedBlueprintVariants } from '@/lib/blueprint/resolveLoadedVariants'
import { resolveRequiredBlueprintFields } from '@/lib/blueprint/regenerateDefaults'
import type { ReimagineFoundationField } from '@/components/vision/ReimagineFoundationDialog'
import { normalizeVariantFoundation } from '@/lib/treatment/blueprintFoundation'
import { resolveSeriesArtStyle } from '@/lib/series/seriesIdeation'
import { checkBeatsPatch } from '@/lib/treatment/blueprintRevisionValidate'
import { focusScopeForRecommendations } from '@/lib/treatment/resonanceFixInstructions'
import { toast } from 'sonner'
import {
  createPersistedBlueprintAR,
  loadBlueprintARFromMetadata,
} from '@/lib/types/audienceResonance'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import { useProcessWithOverlay } from '@/hooks/useProcessWithOverlay'
import ThumbnailPromptDrawer from '@/components/project/ThumbnailPromptDrawer'
const TreatmentCard = dynamic(
  () => import('@/components/blueprint/TreatmentCard').then((mod) => mod.TreatmentCard),
  { ssr: false }
)
import TopProgressBar from '@/components/ui/TopProgressBar'
import GeneratingOverlay from '@/components/ui/GeneratingOverlay'
import { BlueprintTtsProvider } from '@/contexts/BlueprintTtsContext'
import { BlueprintTtsProgressBar } from '@/components/blueprint/BlueprintTtsProgressBar'
import { BlueprintOnboarding } from '@/components/blueprint/BlueprintOnboarding'
import { useStoryLocale } from '@/i18n/useStoryLocale'
import {
  mergeEntityI18nIntoMetadata,
  readContentEntityI18n,
  withContentStampedSourceLocale,
} from '@/i18n/content/entityI18n'
import { useContentTranslation } from '@/i18n/content/useContentTranslation'
import {
  buildTreatmentVariantDisplayFields,
  treatmentVariantPathPrefix,
} from '@/i18n/content/buildBlueprintDisplayFields'
import { ProductEmptyState } from '@/components/product'
import { BlueprintResonanceStrip } from '@/components/blueprint/BlueprintResonanceStrip'
import { BlueprintNextStepBanner } from '@/components/blueprint/BlueprintNextStepBanner'
import { ClientOrderStudioBanner } from '@/components/blueprint/ClientOrderStudioBanner'
import { StartProductionDialog } from '@/components/blueprint/StartProductionDialog'
import {
  estimateBlueprintProjectCost,
  parseBlueprintEstimatorOptionsFromSavedParams,
} from '@/lib/credits/blueprintCostEstimator'
import { useLiveRateCard } from '@/hooks/useLiveRateCard'
import {
  BlueprintRefineDiffBanner,
  type RefineDiffSummary,
} from '@/components/blueprint/BlueprintRefineDiffBanner'
import { useBlueprintProgress } from '@/hooks/studio/useBlueprintProgress'
import { useBlueprintReadiness } from '@/hooks/studio/useBlueprintReadiness'
import { useStartProduction } from '@/hooks/studio/useStartProduction'
import {
  useStudioBlueprintEvents,
  useBlueprintGuideStatus,
  useCueBlueprintMode,
} from '@/hooks/studio/useStudioBlueprintEvents'
import { scrollToBlueprintSection } from '@/lib/blueprint/blueprintProgress'
import {
  buildVisionPhaseContinuityFromVariant,
  resolveBlueprintContinuity,
  type SharedContinuitySource,
} from '@/lib/blueprint/blueprintContinuity'

interface StudioPageClientProps {
  projectId: string;
}

export default function StudioPageClient({ projectId }: StudioPageClientProps) {
  const t = useTranslations('blueprint.studio');
  const searchParams = useSearchParams();
  const router = useRouter();
  const { data: session, status: authStatus } = useSession();
  const {
    guide,
    resetProject,
    updateTitle,
    updateTreatment,
    setTreatmentVariants,
    variantsLastModified,
    updateTreatmentVariant,
  } = useGuideStore(
    useShallow((s) => ({
      guide: s.guide,
      resetProject: s.resetProject,
      updateTitle: s.updateTitle,
      updateTreatment: s.updateTreatment,
      setTreatmentVariants: s.setTreatmentVariants,
      variantsLastModified: s.variantsLastModified,
      updateTreatmentVariant: (s as unknown as {
        updateTreatmentVariant: (id: string, patch: Record<string, unknown>) => void
      }).updateTreatmentVariant,
    }))
  );
  const invokeCue = useCueStore((s) => s.invokeCue);
  const currentProject = useStore((s) => s.currentProject);
  const setCurrentProject = useStore((s) => s.setCurrentProject);
  const setBeats = useStore((s) => s.setBeats);
  const setSelectedProjectId = useEnhancedStore((s: any) => s.setSelectedProjectId);
  const [isNewProject, setIsNewProject] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);
  const [showStructureHelp, setShowStructureHelp] = useState(false);
  const loadedProjectRef = useRef<string | null>(null);
  
  // Series episode state
  const [seriesContext, setSeriesContext] = useState<{
    seriesId: string
    seriesTitle: string
    episodeNumber: number
  } | null>(null)
  const [seriesBibleContinuity, setSeriesBibleContinuity] =
    useState<SharedContinuitySource | null>(null)

  const sharedContinuitySource = useMemo<SharedContinuitySource | null>(() => {
    const visionPhase = (currentProject?.metadata as Record<string, any> | undefined)?.visionPhase
    const visionChars = Array.isArray(visionPhase?.characters) ? visionPhase.characters : []
    const visionLocs = [
      ...(Array.isArray(visionPhase?.references?.locationReferences)
        ? visionPhase.references.locationReferences
        : []),
      ...(Array.isArray(visionPhase?.references?.sceneReferences)
        ? visionPhase.references.sceneReferences
        : []),
    ]
    const visionProps = Array.isArray(visionPhase?.references?.objectReferences)
      ? visionPhase.references.objectReferences
      : []
    if (
      !seriesBibleContinuity &&
      !seriesContext &&
      !visionChars.length &&
      !visionLocs.length &&
      !visionProps.length
    ) {
      return null
    }
    return {
      seriesId: seriesContext?.seriesId ?? seriesBibleContinuity?.seriesId ?? null,
      seriesTitle: seriesContext?.seriesTitle ?? seriesBibleContinuity?.seriesTitle ?? null,
      bibleCharacters: seriesBibleContinuity?.bibleCharacters ?? [],
      bibleLocations: seriesBibleContinuity?.bibleLocations ?? [],
      bibleProps: seriesBibleContinuity?.bibleProps ?? [],
      visionCharacters: [
        ...visionChars,
        ...(seriesBibleContinuity?.visionCharacters ?? []),
      ],
      visionLocations: [
        ...visionLocs,
        ...(seriesBibleContinuity?.visionLocations ?? []),
      ],
      visionProps: [
        ...visionProps,
        ...(seriesBibleContinuity?.visionProps ?? []),
      ],
    }
  }, [currentProject?.metadata, seriesBibleContinuity, seriesContext])
  
  // Side panel visibility state
  const [showSidePanel, setShowSidePanel] = useState(true)

  // Language new AI-written content is authored in. Account story language
  // (Settings), not the header interface switcher.
  const { i18n: storyI18n } = useStoryLocale(
    currentProject as { metadata?: Record<string, any> | null } | null
  )

  // Language the stored creative text was written in. Legacy preference-only
  // metadata.i18n stamps (no contentStamped) are treated as English so content
  // MT still runs after the header syncs account story_locale to the UI language.
  const contentI18n = useMemo(
    () =>
      readContentEntityI18n(
        currentProject as { metadata?: Record<string, any> | null } | null
      ),
    [currentProject]
  )

  // Billboard hero uses variants[0] (same as today). Localize title/logline/genre
  // through the content-MT path — chrome catalogs do not cover DB text.
  const heroVariant = guide.treatmentVariants?.[0]
  const heroFields = useMemo(
    () => buildTreatmentVariantDisplayFields(heroVariant as Record<string, unknown> | undefined),
    [heroVariant]
  )
  const { resolve: resolveHero } = useContentTranslation({
    fields: heroFields,
    i18n: contentI18n,
    enabled: Boolean(heroVariant?.id),
  })
  const heroTitle = useMemo(() => {
    if (!heroVariant?.id) return t('untitled')
    const prefix = treatmentVariantPathPrefix(String(heroVariant.id))
    return (
      resolveHero(`${prefix}.title`).text ||
      heroVariant.title ||
      guide.title ||
      t('untitled')
    )
  }, [heroVariant, resolveHero, guide.title, t])
  const heroSubtitle = useMemo(() => {
    if (!heroVariant?.id) return undefined
    const prefix = treatmentVariantPathPrefix(String(heroVariant.id))
    return resolveHero(`${prefix}.logline`).text || heroVariant.logline || undefined
  }, [heroVariant, resolveHero])
  const heroGenre = useMemo(() => {
    if (!heroVariant?.id) return undefined
    const prefix = treatmentVariantPathPrefix(String(heroVariant.id))
    return resolveHero(`${prefix}.genre`).text || heroVariant.genre || undefined
  }, [heroVariant, resolveHero])

  const isProjectCreated = !!(guide.filmTreatment && guide.filmTreatment.trim() !== '' && guide.title && guide.title !== 'Untitled Project');

  // Duration and beat state
  const [beatsView, setBeatsView] = useState<any[]>([])
  const [estimatedRuntime, setEstimatedRuntime] = useState<number | null>(null)

  // Store last input
  const [lastInput, setLastInput] = useState('')
  
  // Auto-save debounce ref and saved indicator
  const autoSaveDebounceRef = useRef<NodeJS.Timeout | null>(null)
  const [isSaved, setIsSaved] = useState(true)
  const [saveError, setSaveError] = useState(false)
  
  // Hero image error state
  const [heroImageError, setHeroImageError] = useState<string | null>(null)
  
  // Hero image prompt builder dialog state
  const [showHeroPromptBuilder, setShowHeroPromptBuilder] = useState(false)
  
  // Hero image edit modal state
  const [showHeroEditModal, setShowHeroEditModal] = useState(false)
  
  // Prompt drawer state for editing hero image prompt (legacy - keeping for compatibility)
  const [showPromptDrawer, setShowPromptDrawer] = useState(false)
  
  // Processing overlay hook for film production animation
  const { execute: executeWithOverlay } = useProcessWithOverlay()
  
  // Clear stale hero-gen flags on mount (in case previous generation failed without cleanup)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      // Clear all hero-gen flags from previous sessions
      Object.keys(sessionStorage).forEach(key => {
        if (key.startsWith('hero-gen-')) {
          sessionStorage.removeItem(key)
        }
      })
    }
  }, [])
  
  // Reimagine dialog state for initial generation
  const [showReimaginDialog, setShowReimaginDialog] = useState(false)
  const [showFoundationReimagineDialog, setShowFoundationReimagineDialog] = useState(false)
  const [foundationFocus, setFoundationFocus] = useState<ReimagineFoundationField | undefined>()
  const returnProductionProjectIdRef = useRef<string | null>(null)
  const autoOpenBlueprintRef = useRef(false)
  const [isGen, setIsGen] = useState(false)
  const [genProgress, setGenProgress] = useState(0)
  const [isGeneratingHeroImage, setIsGeneratingHeroImage] = useState(false)
  const [isUploadingHero, setIsUploadingHero] = useState(false)
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  
  // Collaboration state
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [shareToken, setShareToken] = useState<string | null>(null)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [isSharing, setIsSharing] = useState(false)
  const [collaborationTabSignal, setCollaborationTabSignal] = useState(0)
  const [resonanceTabSignal, setResonanceTabSignal] = useState(0)
  const [foundationTabSignal, setFoundationTabSignal] = useState(0)
  const [budgetTabSignal, setBudgetTabSignal] = useState(0)
  const [isIllustratingBeats, setIsIllustratingBeats] = useState(false)
  const [illustrateBeatsProgress, setIllustrateBeatsProgress] =
    useState<BeatIllustrationProgress | null>(null)
  const illustrateBeatsAbortRef = useRef<AbortController | null>(null)
  useEffect(() => {
    return () => {
      illustrateBeatsAbortRef.current?.abort()
    }
  }, [])
  const [refineDiffSummary, setRefineDiffSummary] = useState<RefineDiffSummary[]>([])
  const hadBlueprintOnLoadRef = useRef(false)
  
  // Audience Resonance v3 persistence
  const [audienceDefinition, setAudienceDefinition] = useState<AudienceDefinition | null>(null)
  const [savedBlueprintAR, setSavedBlueprintAR] =
    useState<PersistedBlueprintAudienceResonance | null>(null)
  const [legacyARIntent, setLegacyARIntent] = useState<AudienceIntent | null>(null)

  const [blueprintRefineOpen, setBlueprintRefineOpen] = useState(false)
  const [blueprintRefineRecs, setBlueprintRefineRecs] = useState<
    BlueprintAudienceRecommendation[] | undefined
  >()
  const [blueprintRefineTab, setBlueprintRefineTab] = useState<string | undefined>()
  const [blueprintRefineStoryLocale, setBlueprintRefineStoryLocale] = useState<string>('en')
  const [blueprintRefineIntent, setBlueprintRefineIntent] = useState<string | undefined>()
  const [blueprintRefineRewrite, setBlueprintRefineRewrite] = useState(false)
  const blueprintRefineApplyExtraRef = useRef<
    ((patch: Record<string, unknown>) => void) | null
  >(null)

  const activeTreatmentVariant = useMemo(() => {
    const variants = (guide as { treatmentVariants?: Array<{ id: string }> })
      ?.treatmentVariants
    const selectedId = (guide as { selectedTreatmentId?: string })?.selectedTreatmentId
    const id = selectedId || variants?.[0]?.id
    return variants?.find((v) => v.id === id) ?? variants?.[0] ?? null
  }, [guide])

  const { rateCard: liveRateCard } = useLiveRateCard()

  const liveBlueprintCostEstimate = useMemo(() => {
    if (!activeTreatmentVariant) return null
    const meta = (currentProject?.metadata || {}) as Record<string, any>
    return estimateBlueprintProjectCost({
      treatment: activeTreatmentVariant as Record<string, unknown>,
      visionPhase: (meta.visionPhase || null) as Record<string, unknown> | null,
      projectMetadata: meta,
      sunkCreditsUsed: Number(meta.creditsUsed || 0),
      rateCard: liveRateCard,
      options: parseBlueprintEstimatorOptionsFromSavedParams(
        meta.creditsBudgetParams,
        meta.clientOrder
      ),
    })
  }, [activeTreatmentVariant, currentProject?.metadata, liveRateCard])

  const resolvedHeroContinuity = useMemo(
    () =>
      resolveBlueprintContinuity(
        (activeTreatmentVariant || guide.treatmentVariants?.[0]) as Record<string, any> | undefined,
        sharedContinuitySource
      ),
    [activeTreatmentVariant, guide.treatmentVariants, sharedContinuitySource]
  )

  const syncVariantToProductionProject = useCallback(
    async (variant: Record<string, unknown>, productionProjectId: string) => {
      try {
        const normalizedVariant = normalizeVariantFoundation(variant)
        const { resolveVariantArtStyleSpec } = await import('@/lib/treatment/blueprintFoundation')
        const { serializeArtStyleValue } = await import('@/lib/artStyle/globalArtStyle')
        const { buildVisionPhaseContinuityFromVariant } = await import('@/lib/blueprint/blueprintContinuity')
        const resolvedSpec = resolveVariantArtStyleSpec(normalizedVariant)
        const serializedArtStyle = serializeArtStyleValue(resolvedSpec)

        let existingVisionPhase: Record<string, any> | null = null
        try {
          const existingRes = await fetch(`/api/projects/${productionProjectId}?lite=true`, {
            cache: 'no-store',
          })
          if (existingRes.ok) {
            const existingJson = await existingRes.json()
            existingVisionPhase = existingJson?.project?.metadata?.visionPhase || null
          }
        } catch {
          // Non-blocking: fall back to clean continuity merge
        }

        const mergedContinuity = buildVisionPhaseContinuityFromVariant(
          normalizedVariant as Record<string, any>,
          existingVisionPhase
        )

        const res = await fetch(`/api/projects/${productionProjectId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            metadata: {
              artStyle: serializedArtStyle,
              artStyleSpec: resolvedSpec,
              filmTreatmentVariant: normalizedVariant,
              visionPhase: {
                artStyle: serializedArtStyle,
                artStyleSpec: resolvedSpec,
                lookbook: null,
                ...(mergedContinuity.characters.length > 0
                  ? { characters: mergedContinuity.characters }
                  : {}),
                references: mergedContinuity.references,
              },
            },
          }),
        })
        if (!res.ok) throw new Error('Failed to sync variant to Production')
        toast.success(t('syncedToProduction'))
        router.push(`/dashboard/workflow/vision/${productionProjectId}`)
      } catch (error) {
        console.error('[StudioPage] Production sync failed:', error)
        toast.error(t('syncFailed'))
      }
    },
    [router, t]
  )

  useEffect(() => {
    const reimagine = searchParams.get('reimagine')
    if (reimagine !== 'foundation') return
    const focus = searchParams.get('focus')
    const returnId = searchParams.get('returnProjectId')
    if (returnId) returnProductionProjectIdRef.current = returnId
    if (focus === 'artStyle' || focus === 'aspectRatio') {
      setFoundationFocus(focus)
    }
    if (activeTreatmentVariant) {
      setShowFoundationReimagineDialog(true)
      router.replace(`/dashboard/studio/${projectId}`, { scroll: false })
    }
  }, [searchParams, activeTreatmentVariant, projectId, router])

  // Route a fresh Start Project straight into the Blueprint (Start Project) dialog
  // instead of the intermediate empty-state card. The primeBlueprint auto-generate
  // path (series episodes) still bypasses the dialog and must not trigger this.
  useEffect(() => {
    if (autoOpenBlueprintRef.current) return
    const isNewProject = projectId === 'new-project' || projectId?.startsWith('new-project')
    if (!isNewProject) return
    if (isGen) return
    if (guide.treatmentVariants && guide.treatmentVariants.length > 0) return
    const primeInput = (currentProject?.metadata as Record<string, unknown> | undefined)?.blueprintPrimeInput
    if (primeInput) return
    if (searchParams.get('primeBlueprint') === 'true') return
    autoOpenBlueprintRef.current = true
    setShowReimaginDialog(true)
  }, [projectId, isGen, guide.treatmentVariants, currentProject, searchParams])

  const openBlueprintRefine = useCallback((opts?: OpenBlueprintRefineOptions) => {
    const rewrite = Boolean(opts?.rewriteToEnglish)
    const locale = rewrite ? 'en' : (opts?.storyLocale ?? contentI18n.sourceLocale)
    setBlueprintRefineRecs(opts?.resonanceRecommendations)
    setBlueprintRefineTab(opts?.initialScope ?? opts?.initialActiveTab)
    setBlueprintRefineStoryLocale(locale)
    setBlueprintRefineIntent(opts?.initialIntent)
    setBlueprintRefineRewrite(rewrite)
    blueprintRefineApplyExtraRef.current = opts?.onApplyExtra ?? null
    setBlueprintRefineOpen(true)
  }, [contentI18n.sourceLocale])

  const requestBlueprintReanalyze = useCallback((storyLocale?: string) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('sf:blueprint-reanalyze-ar', {
          detail: storyLocale ? { storyLocale } : undefined,
        })
      )
    }
  }, [])

  const handleBlueprintRefineApplied = useCallback((diff: Array<{ field?: string; label?: string; after?: unknown }>) => {
    setRefineDiffSummary(
      diff.map((d) => ({
        label: d.label || d.field || 'Section',
        after: d.after != null ? String(d.after) : undefined,
      }))
    )
  }, [])

  const handleBlueprintRefineApply = useCallback(
    (patch: Record<string, unknown>) => {
      const beatsCheck = checkBeatsPatch(patch)
      if (!beatsCheck.ok) {
        toast.error(beatsCheck.message || 'Revision was incomplete and was not applied')
        return false
      }
      if (activeTreatmentVariant?.id) {
        updateTreatmentVariant(activeTreatmentVariant.id, patch)
      }
      // Stamp the language this job actually wrote, not the leftover project
      // preference or the UI locale. A Spanish rewrite used to re-stamp es
      // even when the model had been asked for English.
      const contentI18nStamp = withContentStampedSourceLocale(blueprintRefineStoryLocale)
      const latestVariantsAfterPatch =
        ((useGuideStore.getState().guide as any)?.treatmentVariants as Array<Record<string, unknown>>) || []
      const patchedActiveVariant =
        latestVariantsAfterPatch.find((v) => v.id === activeTreatmentVariant?.id) ||
        latestVariantsAfterPatch[0]
      const revisedRuntime =
        Number(patch.estimatedDurationMinutes) ||
        resolveBaselineRuntimeMinutes(patchedActiveVariant) ||
        0
      if (Number.isFinite(revisedRuntime) && revisedRuntime > 0) {
        setEstimatedRuntime(revisedRuntime)
      }
      if (currentProject) {
        setCurrentProject({
          ...currentProject,
          metadata: mergeEntityI18nIntoMetadata(
            {
              ...(currentProject.metadata || {}),
              treatmentVariants: latestVariantsAfterPatch,
              ...(revisedRuntime > 0 ? { estimatedRuntime: revisedRuntime } : {}),
            },
            contentI18nStamp
          ),
        })
      }
      // Persist immediately to Postgres via the deep-merging PUT /api/projects/[id]
      // endpoint instead of waiting on the 1.5s debounce timer, so a quick page
      // reload can never revert the Blueprint back to its pre-revision duration.
      if (projectId && !projectId.startsWith('new-project') && latestVariantsAfterPatch.length > 0) {
        if (autoSaveDebounceRef.current) {
          clearTimeout(autoSaveDebounceRef.current)
        }
        const existingFoundation = (
          currentProject?.metadata as Record<string, unknown> | undefined
        )?.filmTreatmentVariant
        const normalizedPatched = patchedActiveVariant
          ? normalizeVariantFoundation(patchedActiveVariant)
          : null
        const i18nMetaPatch = mergeEntityI18nIntoMetadata({}, contentI18nStamp)
        void persistBlueprintMetadata({
          ...i18nMetaPatch,
          treatmentVariants: latestVariantsAfterPatch,
          ...(revisedRuntime > 0 ? { estimatedRuntime: revisedRuntime } : {}),
          ...(existingFoundation && normalizedPatched
            ? { filmTreatmentVariant: normalizedPatched }
            : {}),
        }).then((ok) => {
          if (ok) {
            setIsSaved(true)
            setSaveError(false)
          } else {
            setSaveError(true)
            toast.error('Could not save Blueprint changes to database. Please click Save.')
          }
        })
        if (patchedActiveVariant) {
          void syncActiveBlueprintShare(patchedActiveVariant)
        }
      }
      blueprintRefineApplyExtraRef.current?.(patch)
      blueprintRefineApplyExtraRef.current = null
      const shouldReanalyze = blueprintRefineRewrite
      setBlueprintRefineOpen(false)
      setBlueprintRefineRecs(undefined)
      setBlueprintRefineTab(undefined)
      setBlueprintRefineIntent(undefined)
      setBlueprintRefineRewrite(false)
      if (shouldReanalyze) {
        requestBlueprintReanalyze('en')
      }
    },
    [
      projectId,
      activeTreatmentVariant?.id,
      updateTreatmentVariant,
      blueprintRefineStoryLocale,
      blueprintRefineRewrite,
      currentProject,
      setCurrentProject,
      requestBlueprintReanalyze,
    ]
  )

  const handleBlueprintArtStyleChange = useCallback(
    async (
      variantId: string,
      nextArtStyle: string,
      nextArtStyleSpec?: import('@/lib/artStyle/globalArtStyle').ArtStyleSpec
    ) => {
      const {
        buildArtStyleSpecFromValue,
        normalizeArtStyleSpec,
        serializeArtStyleValue,
      } = await import('@/lib/artStyle/globalArtStyle')
      const { getArtStylePresetName } = await import('@/lib/treatment/blueprintFoundation')

      const baseSpec = nextArtStyleSpec
        ? normalizeArtStyleSpec(nextArtStyleSpec, nextArtStyle)
        : buildArtStyleSpecFromValue(nextArtStyle)
      const confirmedSpec = {
        ...baseSpec,
        lockedBySeriesId: undefined,
        lockedBySeriesTitle: undefined,
        confirmed: true,
        confirmedAt: new Date().toISOString(),
        source: baseSpec.source === 'ai-recommended' ? ('ai-recommended' as const) : ('blueprint' as const),
      }
      const serialized = serializeArtStyleValue(confirmedSpec)
      const presetDisplayName = getArtStylePresetName(serialized)

      const existingVariants =
        ((useGuideStore.getState().guide as any)?.treatmentVariants as Array<Record<string, unknown>>) || []
      const targetBefore =
        existingVariants.find((v) => String(v.id) === String(variantId)) || existingVariants[0]
      const normalizedPatched = normalizeVariantFoundation({
        ...(targetBefore || {}),
        artStyle: serialized,
        artStyleSpec: confirmedSpec,
        visual_style:
          confirmedSpec.presetId && confirmedSpec.presetId !== 'custom'
            ? presetDisplayName
            : confirmedSpec.stylePrompt || confirmedSpec.title,
      })

      updateTreatmentVariant(variantId, {
        artStyle: normalizedPatched.artStyle,
        artStyleSpec: normalizedPatched.artStyleSpec,
        visual_style: normalizedPatched.visual_style,
      })

      const latestVariantsAfterPatch =
        ((useGuideStore.getState().guide as any)?.treatmentVariants as Array<Record<string, unknown>>) || []
      const existingMeta = (currentProject?.metadata || {}) as Record<string, any>
      const existingVisionPhase = existingMeta.visionPhase as Record<string, any> | undefined
      const visionPhasePatch = {
        ...(existingVisionPhase || {}),
        artStyle: serialized,
        artStyleSpec: confirmedSpec,
        lookbook: null,
      }

      if (currentProject) {
        setCurrentProject({
          ...currentProject,
          metadata: {
            ...existingMeta,
            artStyle: serialized,
            artStyleSpec: confirmedSpec,
            treatmentVariants: latestVariantsAfterPatch,
            ...(existingMeta.filmTreatmentVariant
              ? { filmTreatmentVariant: normalizedPatched }
              : {}),
            visionPhase: visionPhasePatch,
          } as typeof currentProject.metadata,
        })
      }

      if (projectId && !projectId.startsWith('new-project') && latestVariantsAfterPatch.length > 0) {
        if (autoSaveDebounceRef.current) {
          clearTimeout(autoSaveDebounceRef.current)
        }
        const ok = await persistBlueprintMetadata({
          artStyle: serialized,
          artStyleSpec: confirmedSpec,
          treatmentVariants: latestVariantsAfterPatch,
          ...(existingMeta.filmTreatmentVariant
            ? { filmTreatmentVariant: normalizedPatched }
            : {}),
          visionPhase: {
            artStyle: serialized,
            artStyleSpec: confirmedSpec,
            lookbook: null,
          },
        })
        if (ok) {
          setIsSaved(true)
          setSaveError(false)
          toast.success(`Art style updated to ${confirmedSpec.title || presetDisplayName}`)
        } else {
          setSaveError(true)
          toast.error('Could not save art style to database. Please click Save.')
        }
        void syncActiveBlueprintShare(normalizedPatched)
      } else {
        toast.success(`Art style set to ${confirmedSpec.title || presetDisplayName}`)
      }
    },
    [projectId, updateTreatmentVariant, currentProject, setCurrentProject]
  )
  
  const applyShareResult = useCallback(
    (result: { token: string; sessionId: string; url: string }, copy = true) => {
      setSessionId(result.sessionId)
      setShareToken(result.token)
      setShareUrl(result.url)
      setCollaborationTabSignal((n) => n + 1)
      setShowSidePanel(true)
      if (copy) {
        navigator.clipboard.writeText(result.url).catch(() => {})
        toast.success(t('toast.shareLinkReady'))
      }
    },
    []
  )

  // Migrate projects from pre-login localStorage owner id to authenticated user
  useEffect(() => {
    if (authStatus !== 'authenticated' || !session?.user?.id) return
    const legacyId =
      typeof window !== 'undefined' ? localStorage.getItem('authUserId') : null
    if (!legacyId || legacyId === session.user.id) return

    ;(async () => {
      try {
        const res = await fetch('/api/projects/sync-ownership', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            oldUserId: legacyId,
            newUserId: session.user.id,
          }),
        })
        if (res.ok) {
          localStorage.removeItem('authUserId')
        }
      } catch {
        /* non-fatal */
      }
    })()
  }, [authStatus, session?.user?.id])

  // Restore active share link for this project
  useEffect(() => {
    if (!projectId || projectId.startsWith('new-project')) return
    let cancelled = false
    ;(async () => {
      const active = await fetchActiveBlueprintShare(projectId)
      if (!cancelled && active) {
        applyShareResult(active, false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [projectId, applyShareResult])

  const [listenOnlyShare, setListenOnlyShare] = useState(false)

  const handleShare = async (opts?: {
    forceNew?: boolean
    listenOnly?: boolean
    clientMode?: boolean
  }) => {
    if (!projectId || projectId.startsWith('new-project')) {
      toast.error(t('toast.saveBeforeSharing'))
      return
    }

    const variants = (guide as any)?.treatmentVariants
    if (!variants?.length) {
      toast.error(t('toast.generateBeforeSharing'))
      return
    }

    const selectedId = (guide as any)?.selectedTreatmentId
    const variant =
      variants.find((v: { id: string }) => v.id === selectedId) || variants[0]
    if (!variant) {
      toast.error(t('toast.noVariantToShare'))
      return
    }

    const clientOrderMeta = (
      (currentProject?.metadata as Record<string, unknown> | undefined)
        ?.clientOrder || null
    ) as Record<string, unknown> | null
    const isClientProj = Boolean(clientOrderMeta?.isClientProject)
    const effectiveClientMode = opts?.clientMode ?? isClientProj

    setIsSharing(true)
    try {
      const heroImageUrl = resolveBlueprintHeroImageUrl(variant as Record<string, unknown>)

      const listenOnly = opts?.listenOnly ?? listenOnlyShare
      const result = await createBlueprintShare({
        projectId,
        variantId: variant.id,
        treatment: variant,
        heroImageUrl,
        audienceDefinition: audienceDefinition ?? null,
        expiresInDays: listenOnly ? undefined : 14,
        forceNew: opts?.forceNew === true,
        allowFeedback: !listenOnly,
        neverExpires: listenOnly,
        clientMode: effectiveClientMode,
        maxFeedbackRounds:
          typeof clientOrderMeta?.maxFeedbackRounds === 'number'
            ? clientOrderMeta.maxFeedbackRounds
            : undefined,
      })

      if (result.success) {
        applyShareResult(result)
        toast.success(
          result.reused
            ? 'Share link ready — generate section audio in Collaborate when you are ready'
            : 'Share link created — generate section audio in Collaborate when you are ready'
        )
      } else {
        const msg =
          result.status === 401
            ? 'Sign in to create a share link'
            : result.status === 403
              ? result.error || 'You do not have permission to share this project'
              : result.error || 'Failed to create share link'
        toast.error(msg)
        console.error('[handleShare]', result)
      }
    } catch (error) {
      console.error('Share failed:', error)
      toast.error(t('toast.shareLinkFailed'))
    } finally {
      setIsSharing(false)
    }
  }

  /** Push latest variant (e.g. new hero URL) into the active share payload without creating a new link. */
  const syncActiveBlueprintShare = useCallback(
    async (variant: Record<string, unknown>) => {
      if (!projectId || projectId.startsWith('new-project')) return

      const variantId = typeof variant.id === 'string' ? variant.id : ''
      if (!variantId) return

      const active = shareToken
        ? { token: shareToken }
        : await fetchActiveBlueprintShare(projectId)
      if (!active) return

      const heroImageUrl = resolveBlueprintHeroImageUrl(variant)
      const result = await createBlueprintShare({
        projectId,
        variantId,
        treatment: variant,
        heroImageUrl,
        audienceDefinition: audienceDefinition ?? null,
        expiresInDays: 14,
      })

      if (result.success) {
        applyShareResult(result, false)
      } else {
        console.warn('[syncActiveBlueprintShare]', result.error)
      }
    },
    [projectId, shareToken, audienceDefinition, applyShareResult]
  )

  // Unified Start Production handoff (shared gate for toolbar + AR panel)
  const {
    isStarting: isStartingProduction,
    showPreflight,
    pendingGate,
    requestStartProduction: openStartProductionFlow,
    confirmStartProduction,
    cancelStartProduction,
  } = useStartProduction(projectId)

  const { checklist, evaluateGate } = useBlueprintReadiness({
    hasBlueprint: !!((guide as any)?.treatmentVariants?.length),
    variant: (activeTreatmentVariant as Record<string, unknown> | null) ?? null,
    audienceDefinition,
    savedBlueprintAR,
    estimatedRuntimeMinutes: estimatedRuntime,
  })

  const handleRequestStartProduction = useCallback(() => {
    const variants = (guide as any)?.treatmentVariants
    const selectedId = (guide as any)?.selectedTreatmentId
    const v =
      variants?.find((variant: any) => variant.id === selectedId) || variants?.[0]
    if (!v) {
      toast.error(t('toast.noVariantFound'))
      return
    }
    const gate = evaluateGate(false)
    openStartProductionFlow(v, gate)
  }, [guide, openStartProductionFlow, evaluateGate])

  const handleProceedToScripting = handleRequestStartProduction

  const persistBlueprintMetadata = async (
    extra: Record<string, unknown>
  ) => {
    if (!projectId || projectId.startsWith('new-project')) return false
    const latestProject = useStore.getState().currentProject || currentProject
    const latestGuide = useGuideStore.getState().guide || guide
    const latestVariants = ((latestGuide as any).treatmentVariants || []) as Array<
      Record<string, unknown>
    >
    const selectedId = (latestGuide as any).selectedTreatmentId
    const activeVar =
      latestVariants.find((v) => v.id === selectedId) || latestVariants[0]
    const existingFoundation = (
      latestProject?.metadata as Record<string, unknown> | undefined
    )?.filmTreatmentVariant
    const resolvedRuntime =
      (typeof extra.estimatedRuntime === 'number' && extra.estimatedRuntime > 0
        ? extra.estimatedRuntime
        : null) ??
      resolveBaselineRuntimeMinutes(activeVar) ??
      estimatedRuntime

    // Send ONLY Blueprint-owned metadata fields to PUT /api/projects/[id],
    // which performs a transactional row-locked deep merge on the server.
    // Re-uploading the entire currentProject.metadata blob can exceed Vercel's
    // 4.5MB limit on projects with Vision scenes and fail silently.
    const blueprintPatch: Record<string, unknown> = {
      blueprintInput: lastInput,
      filmTreatment: latestGuide.filmTreatment,
      treatmentVariants: latestVariants,
      beats: beatsView,
      ...(resolvedRuntime != null ? { estimatedRuntime: resolvedRuntime } : {}),
      audienceDefinition:
        audienceDefinition ??
        ((latestProject?.metadata as Record<string, unknown> | undefined)?.audienceDefinition as
          | AudienceDefinition
          | undefined) ??
        null,
      blueprintAudienceResonance: savedBlueprintAR,
      ...(existingFoundation && activeVar
        ? { filmTreatmentVariant: normalizeVariantFoundation(activeVar) }
        : {}),
      ...extra,
    }
    const resolvedTitle =
      (typeof extra.title === 'string' && extra.title.trim()) ||
      latestGuide.title ||
      latestProject?.title ||
      'Untitled Project'
    const res = await fetch(`/api/projects/${projectId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: resolvedTitle,
        description: latestProject?.description ?? '',
        metadata: blueprintPatch,
      }),
    })
    if (res.ok && latestProject) {
      setCurrentProject({
        ...latestProject,
        title: resolvedTitle,
        metadata: {
          ...(latestProject.metadata || {}),
          ...blueprintPatch,
        },
      })
    }
    return res.ok
  }

  const handleAudienceDefinitionSave = async (def: AudienceDefinition) => {
    setAudienceDefinition(def)
    try {
      const ok = await persistBlueprintMetadata({ audienceDefinition: def })
      if (!ok) throw new Error('Save failed')
    } catch (e) {
      console.error('[StudioPage] audienceDefinition save', e)
      throw e
    }
  }

  const handleAnalysisComplete = async (
    persisted: PersistedBlueprintAudienceResonance
  ) => {
    if (!projectId || projectId.startsWith('new-project')) return
    try {
      setSavedBlueprintAR(persisted)
      setAudienceDefinition(persisted.audienceDefinition)
      const ok = await persistBlueprintMetadata({
        audienceDefinition: persisted.audienceDefinition,
        blueprintAudienceResonance: persisted,
      })
      if (!ok) {
        const { toast } = await import('sonner')
        toast.error(t('toast.analysisSaveFailed'))
      }
    } catch (error) {
      console.error('[StudioPage] Error saving AR analysis:', error)
      try {
        const { toast } = await import('sonner')
        toast.error(t('toast.analysisSaveFailed'))
      } catch {}
    }
  }

  /** Toolbar: default editor with pending recs, or forward explicit opts (e.g. rewrite). */
  const openBlueprintRefineFromToolbar = useCallback((opts?: OpenBlueprintRefineOptions) => {
    if (opts && Object.keys(opts).length > 0) {
      openBlueprintRefine(opts)
      return
    }
    const applied = new Set(savedBlueprintAR?.appliedRecommendationIds ?? [])
    const pending =
      savedBlueprintAR?.analysis?.recommendations?.filter((r) => !applied.has(r.id)) ??
      []
    if (pending.length > 0) {
      openBlueprintRefine({
        resonanceRecommendations: pending,
        initialScope: focusScopeForRecommendations(pending),
        onApplyExtra: () => {
          if (!savedBlueprintAR?.analysis) return
          const audDef =
            audienceDefinition ?? savedBlueprintAR.audienceDefinition
          if (!audDef) return
          const newApplied = [
            ...(savedBlueprintAR.appliedRecommendationIds ?? []),
            ...pending.map((r) => r.id),
          ]
          void handleAnalysisComplete(
            createPersistedBlueprintAR(
              savedBlueprintAR.analysis,
              audDef,
              newApplied,
              savedBlueprintAR.iterationCount ?? 0
            )
          )
        },
      })
      return
    }
    openBlueprintRefine()
  }, [
    audienceDefinition,
    openBlueprintRefine,
    savedBlueprintAR,
    handleAnalysisComplete,
  ])

  // Auto-generate or custom-generate hero image for treatment variant
  // Uses sessionStorage to prevent duplicate generation across navigation
  const generateHeroImage = async (
    variant: any,
    force: boolean = false,
    promptOrOptions?:
      | string
      | {
          prompt?: string
          negativePrompt?: string
          posterType?: string
          artStyle?: string
          characters?: any[]
          sceneReferences?: any[]
          objectReferences?: any[]
        }
  ) => {
    if (!variant?.title) return

    const customOptions =
      typeof promptOrOptions === 'string'
        ? { prompt: promptOrOptions }
        : promptOrOptions || {}
    
    // Check if hero image already exists on the variant
    // Consider image ready if URL exists (status may be missing from database loads)
    const hasExistingImage = variant.heroImage?.url && (variant.heroImage?.status === 'ready' || !variant.heroImage?.status)
    if (hasExistingImage && !force) {
      console.log('[StudioPage] Hero image already exists, skipping generation')
      return
    }
    
    if (force) {
      console.log('[StudioPage] Force regenerating hero image...')
    }

    const heroBlockedKey = `hero-blocked-credits-${variant.id || variant.title}`
    if (!force && typeof window !== 'undefined' && sessionStorage.getItem(heroBlockedKey) === '1') {
      console.log('[StudioPage] Hero image auto-generation blocked for insufficient credits in this session')
      return
    }
    
    // Use sessionStorage to prevent duplicate generation during navigation
    const heroGenKey = `hero-gen-${variant.id || variant.title}`
    if (typeof window !== 'undefined' && sessionStorage.getItem(heroGenKey)) {
      console.log('[StudioPage] Hero image generation already in progress for this variant, skipping')
      return
    }
    
    // Mark as generating
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(heroGenKey, 'generating')
      if (force) sessionStorage.removeItem(heroBlockedKey)
    }
    
    setIsGeneratingHeroImage(true)
    setHeroImageError(null) // Clear previous error

    // Resolve Continuity Library cast, locations, and props for this variant
    const variantContinuity = resolveBlueprintContinuity(
      variant as Record<string, any>,
      sharedContinuitySource
    )
    const defaultCharacters = variantContinuity.cast.map((c) => ({
      name: c.name,
      role: c.role,
      description: c.description,
      appearanceDescription: c.appearance,
      appearance: c.appearance,
      ethnicity: c.ethnicity,
      defaultWardrobe: c.defaultWardrobe,
      wardrobeAccessories: c.wardrobeAccessories,
      keyFeature: c.keyFeature,
      hairStyle: c.hairStyle,
      hairColor: c.hairColor,
      eyeColor: c.eyeColor,
      expression: c.expression,
      build: c.build,
      externalGoal: c.externalGoal,
      internalNeed: c.internalNeed,
      fatalFlaw: c.fatalFlaw,
      arcStartingState: c.arcStartingState,
      referenceImage: c.referenceImage,
    }))
    const defaultSceneRefs = variantContinuity.locations.map((loc, idx) => ({
      id: loc.id || `loc-${idx}`,
      name: loc.name,
      description: [loc.location, loc.atmosphere, loc.furniture_props].filter(Boolean).join('. '),
      location: loc.location,
      atmosphere: loc.atmosphere,
      furniture_props: loc.furniture_props,
      imageUrl: loc.referenceImage,
      type: 'scene' as const,
    }))
    const defaultObjectRefs = variantContinuity.props.map((prop, idx) => ({
      id: prop.id || `prop-${idx}`,
      name: prop.name,
      description: prop.description,
      significance: prop.significance,
      importance: prop.importance,
      category: prop.category,
      imageUrl: prop.referenceImage,
      type: 'object' as const,
    }))
    
    // Wrap in processing overlay for film production animation
    await executeWithOverlay(async () => {
      try {
        console.log('[StudioPage] Generating hero image for:', variant.title)
        
        const response = await fetch('/api/treatment/generate-visual', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: projectId,
            treatment: {
              // Core narrative fields
              title: variant.title,
              logline: variant.logline || '',
              synopsis: variant.synopsis || variant.content || '',
              genre: variant.genre || '',
              opening_hook: variant.opening_hook || '',
              beats: variant.beats || beatsView || [],
              act_breakdown: variant.act_breakdown || undefined,
              // Character, Location & Prop continuity data
              character_descriptions: variant.character_descriptions || defaultCharacters,
              scene_descriptions: variant.scene_descriptions || [],
              prop_descriptions: variant.prop_descriptions || [],
              protagonist: variant.protagonist || '',
              antagonist: variant.antagonist || '',
              // Setting and atmosphere
              setting: variant.setting || '',
              tone: variant.tone || '',
              themes: variant.themes || [],
              // Visual styling
              visual_style: variant.visual_style || variant.visualStyle || '',
              visualStyle: variant.visualStyle || variant.visual_style || '',
              artStyle: customOptions.artStyle || variant.artStyle,
              aspectRatio: variant.aspectRatio,
            },
            visualType: 'hero',
            mood: 'balanced',
            posterType: customOptions.posterType || 'hero-portrait',
            customPrompt: customOptions.prompt,
            negativePrompt: customOptions.negativePrompt,
            artStyle: customOptions.artStyle || variant.artStyle,
            characters: customOptions.characters || defaultCharacters,
            sceneReferences: customOptions.sceneReferences || defaultSceneRefs,
            objectReferences: customOptions.objectReferences || defaultObjectRefs,
          })
        })
        
        if (!response.ok) {
          let errorPayload: any = null
          let errorText = 'Unknown error'
          const contentType = response.headers.get('content-type') || ''
          if (contentType.includes('application/json')) {
            errorPayload = await response.json().catch(() => null)
            errorText = errorPayload?.error || JSON.stringify(errorPayload || {})
          } else {
            errorText = await response.text().catch(() => 'Unknown error')
          }

          // `details`/`code` carry the upstream cause; without them a 500 is undiagnosable
          const detailSuffix = [errorPayload?.code, errorPayload?.details]
            .filter(Boolean)
            .join(': ')

          const requestError = new Error(
            response.status === 402
              ? `Insufficient credits for hero image generation. Need ${errorPayload?.creditsRequired ?? 'more'} credits${typeof errorPayload?.creditsAvailable === 'number' ? ` (available: ${errorPayload.creditsAvailable})` : ''}.`
              : `Hero image generation failed: ${response.status} - ${errorText}${detailSuffix ? ` (${detailSuffix})` : ''}`
          ) as Error & { status?: number; payload?: any }
          requestError.status = response.status
          requestError.payload = errorPayload
          throw requestError
        }
        
        const data = await response.json()
        
        // API returns visuals.heroImage as an object with { id, url, prompt, status, ... }
        if (data.success && data.visuals?.heroImage?.url) {
          // Get CURRENT variants from the store using getState() to avoid stale closure
          const currentVariants = useGuideStore.getState().guide.treatmentVariants || []
          const selectedId = useGuideStore.getState().guide.selectedTreatmentId
          const targetId = variant.id || selectedId || currentVariants[0]?.id
          console.log('[StudioPage] Current variants from store:', currentVariants.length)
          
          const updatedVariants = currentVariants.map((v: any, idx: number) => 
            (targetId ? v.id === targetId : idx === 0)
              ? { ...v, heroImage: data.visuals.heroImage }
              : v
          )
          setTreatmentVariants(updatedVariants)
          await persistBlueprintMetadata({ treatmentVariants: updatedVariants })
          const updatedVariant = updatedVariants.find((v: any) => v.id === targetId) || updatedVariants[0]
          if (updatedVariant) {
            await syncActiveBlueprintShare(updatedVariant as Record<string, unknown>)
          }
          console.log('[StudioPage] Hero image generated & persisted successfully:', data.visuals.heroImage.url)
          
          // Clear the generation flag on success
          if (typeof window !== 'undefined') {
            sessionStorage.removeItem(`hero-gen-${variant.id || variant.title}`)
          }
        } else if (data.error) {
          const details = data.details ? `: ${data.details}` : ''
          throw new Error(`${data.error}${details}`)
        }
      } catch (error: any) {
        console.error('[StudioPage] Hero image generation error:', error)
        const errorMessage = error?.message || 'Failed to generate hero image'
        setHeroImageError(errorMessage)
        if (typeof window !== 'undefined' && error?.status === 402) {
          sessionStorage.setItem(heroBlockedKey, '1')
        }
        try {
          const { toast } = require('sonner')
          const serverMessage = error?.payload?.error
          if (error?.status === 402) {
            toast.error(errorMessage)
          } else if (serverMessage) {
            toast.error(t('toast.heroFailedWithReason', { reason: serverMessage }))
          } else {
            toast.error(t('toast.heroFailed'))
          }
        } catch {}
        // Clear the generation flag on error so user can retry
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem(`hero-gen-${variant.id || variant.title}`)
        }
        throw error // Re-throw to let executeWithOverlay handle it
      } finally {
        setIsGeneratingHeroImage(false)
      }
    }, {
      message: 'Creating cinematic poster image...',
      estimatedDuration: 25,
      operationType: 'image-generation'
    }).catch(() => {
      // Error already handled above
      setIsGeneratingHeroImage(false)
    })
  }

  // Generate film treatment handler
  const handleGenerateBlueprint = async (text: string, opts?: { 
    persona?: 'Narrator'|'Director'; 
    model?: string; 
    rigor?: 'fast'|'balanced'|'thorough'; 
    variantCount?: number;
    // Blueprint dialog options - reduces memory by enabling optimizations
    genre?: string;
    tone?: string;
    duration?: string;
    targetAudience?: string;
    artStyle?: string;
    artStyleSpec?: import('@/lib/artStyle/globalArtStyle').ArtStyleSpec;
    aspectRatio?: string;
    hasStoryDirections?: boolean;
    generateThreeDirections?: boolean;
    format?: string;
    contentIntent?: import('@/lib/content/contentIntent').ContentIntent;
    productionStrategy?: import('@/lib/production/productionStrategy').ProductionStrategyProfile;
  }) => {
    setLastInput(text)
    setIsGen(true)
    startProgress()
    
    // Smart variant count: when user provides explicit settings or story directions, they have clear intent - use 1 variant
    // OOM FIX: Story directions increase prompt complexity significantly, so always use optimized flow
    const hasExplicitSettings = !!(opts?.genre || opts?.tone || opts?.targetAudience || opts?.hasStoryDirections)
    const variantCount = opts?.variantCount ?? (opts?.generateThreeDirections ? 3 : 1)
    console.log('[StudioPage] Generating Blueprint with', variantCount, 'variant(s)', hasExplicitSettings ? '(explicit settings detected)' : '', opts?.hasStoryDirections ? '(story directions active)' : '')
    
    try {
      const liveProjectBeforeGen = useStore.getState().currentProject || currentProject
      const response = await fetch('/api/ideation/film-treatment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: text,
          format: opts?.format || liveProjectBeforeGen?.metadata?.format || 'short_film',
          filmType: opts?.duration || 'auto',
          rigor: opts?.rigor || 'thorough',
          variants: variantCount,
          // Creator credit. The route re-resolves this from the database, so a
          // handle sent from here is discarded rather than credited.
          userName: resolveCreatorName(session?.user) ?? '',
          // Pass dialog settings to enable optimizations (skip core concept, reduce prompt size)
          ...(opts?.genre && { genre: opts.genre }),
          ...(opts?.tone && { tone: opts.tone }),
          ...(opts?.targetAudience && { targetAudience: opts.targetAudience }),
          ...(opts?.artStyle && { artStyle: opts.artStyle }),
          ...(opts?.artStyleSpec && { artStyleSpec: opts.artStyleSpec }),
          ...(opts?.aspectRatio && { aspectRatio: opts.aspectRatio }),
          ...(opts?.contentIntent && { contentIntent: opts.contentIntent }),
          ...(opts?.format && { format: opts.format }),
          ...(opts?.productionStrategy && { productionStrategy: opts.productionStrategy }),
          hasExplicitSettings,
          projectId,
          storyLocale: storyI18n.sourceLocale
        })
      })
      
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}))
        throw new Error(errData.error || 'Failed to generate film treatment')
      }
      
      const data = await response.json()
      
      // API returns 'variants' array (not 'treatments'), with fallback to data.data
      const rawVariants = Array.isArray(data.variants) ? data.variants : (data.data ? [data.data] : [])
      
      if (data.success && rawVariants.length > 0) {
        // Map API variants to format expected by TreatmentCard
        const variants = rawVariants.map((t: any, idx: number) => ({
          id: t.id || `treatment-${Date.now()}-${idx}`,
          label: t.label || t.title || `Variant ${idx + 1}`,
          content: t.synopsis || t.film_treatment || '',
          ...t
        }))

        // Content MT provenance: stamp the language this generation actually used,
        // so a prior preference-only es stamp cannot disable Spanish UI MT.
        const authoredLocale =
          (typeof data.storyLocale === 'string' && data.storyLocale) ||
          storyI18n.sourceLocale
        const contentI18nStamp = withContentStampedSourceLocale(authoredLocale)
        
        console.log('[StudioPage] Film treatment variants received:', variants.length)
        setTreatmentVariants(variants)
        setSavedBlueprintAR(null)

        const latestProject = useStore.getState().currentProject || currentProject
        const existingVisionPhase = (latestProject?.metadata as Record<string, any> | undefined)?.visionPhase
        const syncedContinuity = variants[0]
          ? buildVisionPhaseContinuityFromVariant(variants[0], existingVisionPhase)
          : null
        const nextVisionPhase = syncedContinuity
          ? {
              ...(existingVisionPhase || {}),
              characters: syncedContinuity.characters,
              references: syncedContinuity.references,
            }
          : existingVisionPhase

        setCurrentProject({
          ...(latestProject || {}),
          metadata: mergeEntityI18nIntoMetadata(
            {
              ...(latestProject?.metadata || {}),
              blueprintInput: text,
              filmTreatment: variants[0]?.synopsis || variants[0]?.content || '',
              treatmentVariants: variants,
              ...(nextVisionPhase && { visionPhase: nextVisionPhase }),
              ...(data.beats && { beats: data.beats }),
              ...(data.estimatedRuntime !== undefined && { estimatedRuntime: data.estimatedRuntime }),
              ...(opts?.genre && { genre: opts.genre }),
              ...(opts?.format && { format: opts.format }),
              ...(opts?.contentIntent && { contentIntent: opts.contentIntent }),
              ...(opts?.productionStrategy && { productionStrategy: opts.productionStrategy }),
            },
            contentI18nStamp
          ),
        } as any)
        
        if (variants[0]) {
          updateTitle(variants[0].title || latestProject?.title || 'Untitled Project')
          updateTreatment(variants[0].synopsis || variants[0].content || '')
          
          if (!hadBlueprintOnLoadRef.current) {
            hadBlueprintOnLoadRef.current = true
            setShowSidePanel(true)
            setFoundationTabSignal((s) => s + 1)
            toast.message('Blueprint ready — review Narrative Reasoning for why these choices', {
              duration: 6000,
            })
          }
          
          // Auto-generate hero image for the first variant
          if (!variants[0].heroImage) {
            generateHeroImage(variants[0]).catch(err => {
              console.warn('[StudioPage] Hero image generation failed (non-blocking):', err)
            })
          }
        }
        
        if (data.beats) {
          setBeatsView(data.beats)
          setBeats(data.beats)
        }
        
        if (data.estimatedRuntime) {
          setEstimatedRuntime(data.estimatedRuntime)
        }
        
        // Auto-create project after initial generation if on new-project URL
        // This ensures the project gets a real ID and enables auto-save for future changes.
        if (projectId.startsWith('new-project')) {
          console.log('[StudioPage] Auto-creating project after initial generation...')
          const userId =
            session?.user?.id ||
            (typeof window !== 'undefined'
              ? localStorage.getItem('authUserId') || crypto.randomUUID()
              : 'anonymous')
          if (!session?.user?.id && typeof window !== 'undefined' && !localStorage.getItem('authUserId')) {
            localStorage.setItem('authUserId', userId)
          }

          const createPayload = {
            userId,
            title: variants[0]?.title || 'Untitled Project',
            description: '',
            metadata: mergeEntityI18nIntoMetadata(
              {
                blueprintInput: text,
                filmTreatment: variants[0]?.synopsis || variants[0]?.content || '',
                treatmentVariants: variants,
                ...(nextVisionPhase && { visionPhase: nextVisionPhase }),
                beats: data.beats || [],
                estimatedRuntime: data.estimatedRuntime || null,
                ...(opts?.genre && { genre: opts.genre }),
                ...(opts?.format && { format: opts.format }),
                ...(opts?.contentIntent && { contentIntent: opts.contentIntent }),
                ...(opts?.productionStrategy && { productionStrategy: opts.productionStrategy }),
              },
              contentI18nStamp
            ),
            currentStep: 'ideation',
          }

          let createdProject: { id: string } | null = null
          let lastCreateErr = ''
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const createRes = await fetch('/api/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(createPayload),
              })
              const createData = await createRes.json().catch(() => ({}))
              if (createRes.ok && createData.success && createData.project?.id) {
                createdProject = createData.project
                break
              }
              lastCreateErr =
                createData.message || createData.error || `HTTP ${createRes.status}`
              if (createRes.status === 403 || createRes.status === 400 || createRes.status === 401) {
                break
              }
            } catch (createErr) {
              lastCreateErr =
                createErr instanceof Error ? createErr.message : 'Network error'
            }
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 600))
            }
          }

          if (createdProject) {
            console.log('[StudioPage] Project auto-created:', createdProject.id)
            setIsSaved(true)
            setSaveError(false)
            setSelectedProjectId?.(createdProject.id)
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('project-updated'))
            }
            // Navigate to the real project URL to enable future auto-saves
            router.replace(`/dashboard/studio/${createdProject.id}`)
          } else {
            console.error('[StudioPage] Auto-create project failed:', lastCreateErr)
            setSaveError(true)
            toast.error(
              `Blueprint generated, but project save failed (${lastCreateErr || 'please retry'}). Click Save before leaving so you don't lose your work.`
            )
          }
        } else if (projectId && !projectId.startsWith('new-project')) {
          void persistBlueprintMetadata({
            title: variants[0]?.title || latestProject?.title || 'Untitled Project',
            blueprintInput: text,
            i18n: contentI18nStamp,
            treatmentVariants: variants,
            ...(nextVisionPhase && { visionPhase: nextVisionPhase }),
            filmTreatment: variants[0]?.synopsis || variants[0]?.content || '',
            beats: data.beats || beatsView,
            estimatedRuntime: data.estimatedRuntime ?? estimatedRuntime,
            blueprintAudienceResonance: null,
          })
        }
      } else {
        // Debug logging for when treatment display fails
        console.warn('[StudioPage] Film treatment not displayed. Response:', {
          success: data.success,
          hasVariants: Array.isArray(data.variants),
          variantsLength: data.variants?.length,
          hasData: !!data.data,
          responseKeys: Object.keys(data)
        })
      }
    } catch (error: any) {
      console.error('[StudioPage] Blueprint generation failed:', error)
      throw error // Re-throw so the calling dialog can surface it
    } finally {
      setIsGen(false)
      stopProgress()
    }
  }

  const handleExport = () => {
    console.log("Exporting PDF...");
  };

  const handleSaveProject = async () => {
    try {
      const userId =
        session?.user?.id ||
        (typeof window !== 'undefined'
          ? localStorage.getItem('authUserId') || crypto.randomUUID()
          : 'anonymous')
      if (!session?.user?.id && typeof window !== 'undefined' && !localStorage.getItem('authUserId')) {
        localStorage.setItem('authUserId', userId)
      }
      
      const blueprintData = {
        title: guide.title || 'Untitled Project',
        description: '',
        metadata: {
          ...(currentProject?.metadata || {}),
          blueprintInput: lastInput,
          filmTreatment: guide.filmTreatment,
          treatmentVariants: (guide as any).treatmentVariants || [],
          beats: beatsView,
          estimatedRuntime: estimatedRuntime,
          audienceDefinition,
          blueprintAudienceResonance: savedBlueprintAR,
        }
      }
      
      if (projectId && !projectId.startsWith('new-project')) {
        const ok = await persistBlueprintMetadata({
          title: guide.title || 'Untitled Project',
        })
        if (ok) {
          setIsSaved(true)
          setSaveError(false)
          setSelectedProjectId?.(projectId)
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('project-updated'))
          }
          toast.success(t('toast.projectSaved'))
        } else {
          setSaveError(true)
          toast.error(t('toast.projectSaveFailed'))
        }
      } else {
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            ...blueprintData,
            currentStep: 'ideation'
          })
        })
        
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.success && data.project?.id) {
          setIsSaved(true)
          setSaveError(false)
          setSelectedProjectId?.(data.project.id)
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('project-updated'))
          }
          toast.success(t('toast.projectCreated'))
          router.push(`/dashboard/studio/${data.project.id}`)
        } else {
          setSaveError(true)
          toast.error(data.message || data.error || t('toast.projectSaveFailed'))
        }
      }
    } catch (error) {
      console.error('Save failed:', error)
      setSaveError(true)
      toast.error(t('toast.projectSaveFailed'))
    }
  };

  // Load project data (or reset stale project state when entering new-project)
  useEffect(() => {
    if (!projectId) return
    if (projectId === 'new-project' || projectId.startsWith('new-project')) {
      if (loadedProjectRef.current !== projectId) {
        loadedProjectRef.current = projectId
        hadBlueprintOnLoadRef.current = false
        autoOpenBlueprintRef.current = true
        resetProject()
        setTreatmentVariants([])
        updateTreatment('')
        updateTitle('')
        setCurrentProject(null)
        setBeats([])
        setBeatsView([])
        setEstimatedRuntime(null)
        setAudienceDefinition(null)
        setSavedBlueprintAR(null)
        setLegacyARIntent(null)
        setSeriesContext(null)
        setSeriesBibleContinuity(null)
        setSessionId(null)
        setShareToken(null)
        setShareUrl(null)
        setLastInput('')
        setRefineDiffSummary([])
        setHeroImageError(null)
        setShowReimaginDialog(true)
      }
      return
    }
    // Prevent re-loading the same project
    if (loadedProjectRef.current === projectId) return
    autoOpenBlueprintRef.current = false
    
    const load = async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, { cache: 'no-store' })
        if (res.ok) {
          const responseData = await res.json()
          // API returns { success: true, project: { ... } } - unwrap the project object
          const projectData = responseData.project || responseData
          loadedProjectRef.current = projectId
          setCurrentProject(projectData)
          // Preserve an explicitly pinned normal project on the Dashboard; only
          // auto-populate selectedProjectId when nothing valid is pinned yet.
          const currentPinned = (useEnhancedStore.getState() as any)?.selectedProjectId
          if (!isDemoProjectId(projectId) && (!currentPinned || isDemoProjectId(currentPinned))) {
            setSelectedProjectId?.(projectId)
          }
          
          console.log('[StudioPage] Loading project data:', {
            projectId,
            hasProject: !!responseData.project,
            title: projectData?.title,
            metadataKeys: Object.keys(projectData?.metadata || {})
          })
          
          // Several metadata fields can hold a blueprint; resolveLoadedBlueprintVariants
          // owns the precedence so the saved working copy is never shadowed by an
          // older approved snapshot.
          const metadata = projectData?.metadata || {}
          const resolvedBlueprint = resolveLoadedBlueprintVariants(metadata, projectData?.title)
          const hasStoredBlueprint = resolvedBlueprint.source !== 'none'
          
          // Check if this is a series episode and load shared Series Continuity
          const resolvedSeriesId = projectData.series_id || metadata.seriesId
          const resolvedEpNum =
            projectData.episode_number ?? metadata.episodeNumber ?? 1
          if (resolvedSeriesId) {
            setSeriesContext({
              seriesId: String(resolvedSeriesId),
              seriesTitle: String(metadata.seriesTitle || ''),
              episodeNumber: Number(resolvedEpNum) || 1,
            })
            console.log(
              '[StudioPage] Series episode detected:',
              metadata.seriesTitle || resolvedSeriesId,
              'Ep',
              resolvedEpNum
            )
            void (async () => {
              try {
                const [seriesRes, refsRes] = await Promise.all([
                  fetch(`/api/series/${resolvedSeriesId}`).catch(() => null),
                  fetch(`/api/series/${resolvedSeriesId}/production-references`).catch(() => null),
                ])
                const seriesJson = seriesRes?.ok ? await seriesRes.json().catch(() => null) : null
                const refsJson = refsRes?.ok ? await refsRes.json().catch(() => null) : null
                const seriesData = seriesJson?.series || seriesJson
                const bible = seriesData?.production_bible || seriesData?.productionBible || {}
                const resolvedSeriesTitle =
                  seriesData?.title || metadata.seriesTitle || 'Series'
                setSeriesContext({
                  seriesId: String(resolvedSeriesId),
                  seriesTitle: String(resolvedSeriesTitle),
                  episodeNumber: Number(resolvedEpNum) || 1,
                })
                const byProjectGroups = Object.values(
                  (refsJson?.byProjectId || {}) as Record<string, any>
                )
                const libraryChars = [
                  ...(Array.isArray(refsJson?.library?.characters)
                    ? refsJson.library.characters
                    : []),
                  ...byProjectGroups.flatMap((g: any) =>
                    Array.isArray(g?.characters) ? g.characters : []
                  ),
                  ...(Array.isArray(refsJson?.characters) ? refsJson.characters : []),
                ]
                const libraryLocs = [
                  ...(Array.isArray(refsJson?.library?.locations)
                    ? refsJson.library.locations
                    : []),
                  ...byProjectGroups.flatMap((g: any) =>
                    Array.isArray(g?.locations) ? g.locations : []
                  ),
                  ...(Array.isArray(refsJson?.sceneReferences)
                    ? refsJson.sceneReferences
                    : []),
                ]
                const libraryProps = [
                  ...(Array.isArray(refsJson?.library?.props) ? refsJson.library.props : []),
                  ...byProjectGroups.flatMap((g: any) =>
                    Array.isArray(g?.props) ? g.props : []
                  ),
                  ...(Array.isArray(refsJson?.objectReferences)
                    ? refsJson.objectReferences
                    : []),
                ]
                setSeriesBibleContinuity({
                  seriesId: String(resolvedSeriesId),
                  seriesTitle: String(resolvedSeriesTitle),
                  bibleCharacters: Array.isArray(bible.characters) ? bible.characters : [],
                  bibleLocations: Array.isArray(bible.locations) ? bible.locations : [],
                  bibleProps: Array.isArray(bible.props) ? bible.props : [],
                  visionCharacters: libraryChars,
                  visionLocations: libraryLocs,
                  visionProps: libraryProps,
                })
              } catch (seriesErr) {
                console.warn('[StudioPage] Non-fatal error loading Series continuity:', seriesErr)
              }
            })()
          } else {
            setSeriesContext(null)
            setSeriesBibleContinuity(null)
          }
          
          if (hasStoredBlueprint) {
            if (resolvedBlueprint.treatmentText) {
              updateTreatment(resolvedBlueprint.treatmentText)
            }
            setTreatmentVariants(
              resolvedBlueprint.variants as Parameters<typeof setTreatmentVariants>[0]
            )
            hadBlueprintOnLoadRef.current = true
            console.log(
              `[StudioPage] Restored blueprint from ${resolvedBlueprint.source}:`,
              resolvedBlueprint.variants.length
            )
          } else {
            // Clear any stale treatment state from a previously viewed project
            setTreatmentVariants([])
            updateTreatment('')
            hadBlueprintOnLoadRef.current = false
            if (typeof metadata.blueprintPrimeInput === 'string' && metadata.blueprintPrimeInput.trim()) {
              setLastInput(metadata.blueprintPrimeInput)
            }
          }
          
          if (projectData.title) {
            updateTitle(projectData.title)
          }
          
          if (metadata.beats) {
            setBeats(metadata.beats)
            setBeatsView(metadata.beats)
          }
          
          if (!hasStoredBlueprint && Array.isArray(metadata.beats)) {
            setBeatsView(metadata.beats)
          }
          
          const restoredRuntime =
            (hasStoredBlueprint
              ? resolveBaselineRuntimeMinutes(
                  resolvedBlueprint.variants[0] as Record<string, unknown> | undefined
                )
              : null) ??
            (typeof metadata.estimatedRuntime === 'number' && metadata.estimatedRuntime > 0
              ? metadata.estimatedRuntime
              : null)
          if (restoredRuntime != null) {
            setEstimatedRuntime(restoredRuntime)
          }
          
          const { audienceDefinition: loadedDef, persisted: loadedAR } =
            loadBlueprintARFromMetadata(metadata)
          if (loadedDef) setAudienceDefinition(loadedDef)
          if (loadedAR) setSavedBlueprintAR(loadedAR)
          if (metadata.audienceResonance?.intent && !loadedDef) {
            setLegacyARIntent(metadata.audienceResonance.intent as AudienceIntent)
          }
          
          console.log('[StudioPage] Project data loaded:', projectData.id)
          
          // Auto-generate hero image if treatment exists but hero image doesn't
          const loadedVariant = resolvedBlueprint.variants[0] as
            | { title?: string; heroImage?: { url?: string } }
            | undefined
          if (loadedVariant?.title && !loadedVariant?.heroImage?.url) {
            console.log('[StudioPage] Treatment loaded without hero image, auto-generating...')
            // Use setTimeout to allow state to settle before generating
            setTimeout(() => generateHeroImage(loadedVariant), 500)
          }

          // Directly check URL for primeBlueprint bypasses hydration delays.
          // Also auto-generate if a series episode has blueprintPrimeInput and no
          // stored Blueprint yet (e.g., if ?primeBlueprint=true was stripped on a prior reload).
          const urlParams = new URLSearchParams(window.location.search)
          const isPrimeBlueprint = urlParams.get('primeBlueprint') === 'true'
          const hasBlueprintPrimeInput = Boolean(metadata.blueprintPrimeInput) && !hasStoredBlueprint

          if (hasBlueprintPrimeInput && (isPrimeBlueprint || Boolean(metadata.seriesId))) {
            console.log('[StudioPage] Series episode detected - auto-generating Blueprint directly from load()')
            if (isPrimeBlueprint) {
              router.replace(`/dashboard/studio/${projectId}`, { scroll: false })
            }
            setIsGen(true)
            startProgress()
            setTimeout(() => {
              // Match the exact field resolution and generation options used by
              // the Reimagine Blueprint dialog (resolveRequiredBlueprintFields).
              const seed = (metadata.episodeSeed || metadata.approvedTreatment || {}) as Record<
                string,
                any
              >
              const primeIntent = resolveContentIntentFromMetadata({
                contentIntent: metadata.contentIntent,
                genre: metadata.genre || projectData.genre || seed.genre,
                format: metadata.format || projectData.metadata?.format,
              })
              const required = resolveRequiredBlueprintFields({
                synopsis: metadata.blueprintPrimeInput,
                logline: seed.logline,
                genre: metadata.genre || projectData.genre || seed.genre,
                tone: metadata.tone || projectData.tone || seed.tone,
                toneDescription: seed.tone_description || seed.tone_style,
                contentIntent: primeIntent,
                fallbackSynopsis: projectData.description,
                fallbackGenre: metadata.genre || projectData.genre,
                fallbackTone: metadata.tone || projectData.tone,
                fallbackIntent: primeIntent,
              })
              handleGenerateBlueprint(required.synopsis, {
                genre: required.genre,
                tone: required.tone,
                targetAudience:
                  metadata.targetAudience ||
                  metadata.audienceDefinition?.description ||
                  projectData.target_audience ||
                  undefined,
                artStyle: resolveSeriesArtStyle({ metadata }),
                aspectRatio:
                  metadata.aspectRatio ||
                  metadata.visionPhase?.generationSettings?.aspectRatio,
                variantCount: 1,
                hasStoryDirections: false,
                rigor: 'thorough',
                contentIntent: required.contentIntent,
                format:
                  metadata.format ||
                  projectData.metadata?.format ||
                  defaultFormatForIntent(required.contentIntent),
              }).catch((err) => {
                console.error('[StudioPage] Auto-generation failed:', err)
                toast.error(t('toast.autoGenerateFailed'))
              })
            }, 300)
          }
        }
      } catch (err) {
        console.error('[StudioPage] Failed to load project:', err)
      }
    }
    load()
  }, [projectId, resetProject, setCurrentProject, setBeats, updateTreatment, setTreatmentVariants, updateTitle])

  // Auto-save effect - debounced to prevent excessive API calls
  // Access treatmentVariants with proper typing (not in ProductionGuide interface yet)
  const treatmentVariants = (guide as any)?.treatmentVariants || []
  const hasBlueprint = treatmentVariants.length > 0

  const blueprintProgress = useBlueprintProgress({
    hasBlueprint,
    isGenerating: isGen,
    hasConceptInput: !!(lastInput?.trim() || guide.filmTreatment?.trim()),
    audienceDefinition,
    savedBlueprintAR,
    shareUrl,
    hasShareLink: !!shareUrl,
  })

  useBlueprintGuideStatus(blueprintProgress)
  useCueBlueprintMode(projectId, hasBlueprint)

  const openResonancePanel = useCallback(() => {
    setShowSidePanel(true)
    setResonanceTabSignal((s) => s + 1)
  }, [])

  const openCollaboratePanel = useCallback(() => {
    setShowSidePanel(true)
    setCollaborationTabSignal((s) => s + 1)
  }, [])

  const openFoundationPanel = useCallback(() => {
    setShowSidePanel(true)
    setFoundationTabSignal((s) => s + 1)
  }, [])

  const openBudgetPanel = useCallback(() => {
    setShowSidePanel(true)
    setBudgetTabSignal((s) => s + 1)
  }, [])

  const handleProjectMetadataPatched = useCallback(
    (patch: Record<string, unknown>) => {
      const latest = useStore.getState().currentProject || currentProject
      if (!latest) return
      setCurrentProject({
        ...latest,
        metadata: {
          ...(latest.metadata || {}),
          ...patch,
        },
      })
    },
    [currentProject, setCurrentProject]
  )

  const handleIllustrateAllBeats = useCallback(async () => {
    if (!projectId || projectId.startsWith('new-project')) {
      toast.error('Save the Blueprint project before generating beat illustrations')
      return
    }
    const variants = (useGuideStore.getState().guide as any)?.treatmentVariants || []
    const selectedId = (useGuideStore.getState().guide as any)?.selectedTreatmentId
    const targetVariant =
      variants.find((v: any) => v.id === selectedId) || variants[0]
    if (!targetVariant?.id) return

    const indices = collectBeatIndicesToIllustrate(targetVariant.beats)
    if (indices.length === 0) {
      toast.info('All chapters already have storyboard illustrations')
      return
    }

    const controller = new AbortController()
    illustrateBeatsAbortRef.current = controller
    setIsIllustratingBeats(true)
    setIllustrateBeatsProgress({
      completed: 0,
      failed: 0,
      total: indices.length,
      inFlight: 0,
      activeIndices: [],
      throttledToSequential: false,
    })

    try {
      const queueResult = await runBeatIllustrationQueue<Record<string, any>>({
        indices,
        concurrency: BEAT_ILLUSTRATION_CONCURRENCY,
        signal: controller.signal,
        onProgress: (progress) => setIllustrateBeatsProgress(progress),
        runBeat: async (idx, _attempt, signal) => {
          const latestVariants = (useGuideStore.getState().guide as any)?.treatmentVariants || []
          const latestVariant =
            latestVariants.find((v: any) => v.id === targetVariant.id) || targetVariant
          const res = await fetch('/api/blueprint/beats/illustrate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              projectId,
              variantId: targetVariant.id,
              beatIndex: idx,
              skipShareSync: true,
              ...(Array.isArray(latestVariant.beats) && latestVariant.beats.length > 0
                ? { beats: latestVariant.beats }
                : {}),
            }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok || !data.success) {
            return {
              ok: false,
              status: res.status,
              error: data.error || `Chapter ${idx + 1} illustration failed`,
              retryable: Boolean(data.retryable),
              retryAfterMs: typeof data.retryAfterMs === 'number' ? data.retryAfterMs : undefined,
            }
          }
          return { ok: true, status: res.status, data }
        },
        onBeatComplete: (_idx, data) => {
          const illustratedByIndex =
            data.illustratedByIndex && typeof data.illustratedByIndex === 'object'
              ? data.illustratedByIndex
              : extractBeatIllustrationsMap(data.beats)
          if (Object.keys(illustratedByIndex).length > 0) {
            // Re-read the latest variant from store and merge ONLY image URLs so
            // beat durations, AR edits, and runtime fields can never be regressed.
            const latestVariants = (useGuideStore.getState().guide as any)?.treatmentVariants || []
            const latestVariant =
              latestVariants.find((v: any) => v.id === targetVariant.id) || targetVariant
            const mergedBeats = mergeBeatIllustrationsIntoBeats(
              Array.isArray(latestVariant.beats) ? latestVariant.beats : [],
              illustratedByIndex
            )
            updateTreatmentVariant(targetVariant.id, { beats: mergedBeats })
          }
        },
      })

      if (queueResult.completedIndices.length > 0) {
        const latestVariants = (useGuideStore.getState().guide as any)?.treatmentVariants || []
        const latestVariant =
          latestVariants.find((v: any) => v.id === targetVariant.id) || targetVariant
        await syncActiveBlueprintShare(latestVariant)
      }

      if (queueResult.fatalError) {
        toast.error(queueResult.fatalError.message)
      } else if (queueResult.aborted) {
        toast.info(
          queueResult.completedIndices.length > 0
            ? `Cancelled — saved ${queueResult.completedIndices.length}/${queueResult.total} storyboard beats`
            : 'Beat illustration cancelled'
        )
      } else if (queueResult.failedItems.length === 0) {
        toast.success(
          `Illustrated ${queueResult.completedIndices.length}/${queueResult.total} storyboard ${
            queueResult.completedIndices.length === 1 ? 'beat' : 'beats'
          }`
        )
      } else if (queueResult.completedIndices.length > 0) {
        toast.warning(
          `Illustrated ${queueResult.completedIndices.length}/${queueResult.total} beats (${queueResult.failedItems.length} failed — click Illustrate Beats to retry remaining)`
        )
      } else {
        toast.error(queueResult.failedItems[0]?.error || 'Failed to illustrate storyboard beats')
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to illustrate storyboard beats'
      )
    } finally {
      if (illustrateBeatsAbortRef.current === controller) {
        illustrateBeatsAbortRef.current = null
      }
      setIsIllustratingBeats(false)
      setIllustrateBeatsProgress(null)
    }
  }, [projectId, updateTreatmentVariant, syncActiveBlueprintShare])

  /**
   * Closing clears the tab signals so the next open lands on Narrative.
   *
   * The panel unmounts when it closes, and the signals are increments that the
   * panel re-reads on mount. Left set, a creator who once opened Collaborate
   * would keep landing back there every time they reopened the panel.
   */
  const closeSidePanel = useCallback(() => {
    setShowSidePanel(false)
    setCollaborationTabSignal(0)
    setResonanceTabSignal(0)
    setFoundationTabSignal(0)
    setBudgetTabSignal(0)
  }, [])

  const studioEventHandlers = useMemo(
    () => ({
      openReimaginDialog: () => setShowReimaginDialog(true),
      openBlueprintRefine: openBlueprintRefineFromToolbar,
      openResonancePanel,
      openCollaboratePanel,
      handleSave: () => void handleSaveProject(),
      handleShare: () => void handleShare(),
      requestStartProduction: handleRequestStartProduction,
      hasBlueprint,
      hasConceptInput: !!(lastInput?.trim() || guide.filmTreatment?.trim()),
    }),
    [
      openBlueprintRefineFromToolbar,
      openResonancePanel,
      openCollaboratePanel,
      handleRequestStartProduction,
      hasBlueprint,
      lastInput,
      guide.filmTreatment,
    ]
  )

  useStudioBlueprintEvents(studioEventHandlers, blueprintProgress)

  const handleNextStepAction = useCallback(() => {
    if (blueprintProgress.nextStepEvent) {
      window.dispatchEvent(new CustomEvent(blueprintProgress.nextStepEvent))
    }
  }, [blueprintProgress.nextStepEvent])
  
  useEffect(() => {
    // Only auto-save for existing projects (not new-project-*)
    if (!projectId || projectId.startsWith('new-project')) return
    
    // Don't save if no meaningful data exists
    const hasData = treatmentVariants.length > 0 || guide.filmTreatment?.trim()
    if (!hasData) {
      console.debug('[StudioPage] Auto-save skipped: no data to save')
      return
    }
    
    // Debug: log when auto-save triggers
    console.debug('[StudioPage] Auto-save triggered:', { variantsLastModified, variantsCount: treatmentVariants.length })
    
    // Mark as unsaved when data changes
    setIsSaved(false)
    
    // Clear existing debounce timer
    if (autoSaveDebounceRef.current) {
      clearTimeout(autoSaveDebounceRef.current)
    }
    
    // Debounce auto-save by 1.5 seconds
    autoSaveDebounceRef.current = setTimeout(async () => {
      try {
        setSaveError(false)
        // Production reads metadata.filmTreatmentVariant for its beat sheet, so keep
        // it in step with Studio edits. Only refresh when it already exists: Studio
        // must not create a production foundation that was never approved.
        const selectedId = (useGuideStore.getState().guide as any)?.selectedTreatmentId
        const activeVariant =
          treatmentVariants.find((v: any) => v.id === selectedId) || treatmentVariants[0]
        const existingFoundation = (
          currentProject?.metadata as Record<string, unknown> | undefined
        )?.filmTreatmentVariant
        const shouldSyncFoundation = !!existingFoundation && !!activeVariant
        const existingVisionPhase = (
          currentProject?.metadata as Record<string, any> | undefined
        )?.visionPhase
        const syncedContinuity = activeVariant
          ? buildVisionPhaseContinuityFromVariant(
              activeVariant as Record<string, any>,
              existingVisionPhase
            )
          : null
        const normalizedActiveVariant = activeVariant
          ? normalizeVariantFoundation(activeVariant as Record<string, unknown>)
          : null
        const nextArtStyle = normalizedActiveVariant?.artStyle as string | undefined
        const nextArtStyleSpec = normalizedActiveVariant?.artStyleSpec
        const styleChanged =
          Boolean(nextArtStyle) &&
          Boolean(existingVisionPhase?.artStyle) &&
          existingVisionPhase.artStyle !== nextArtStyle
        // Send ONLY lightweight Blueprint-owned visionPhase continuity fields
        // (never re-upload the full multi-MB visionPhase.script!) so PUT
        // /api/projects/[id] safely deep-merges without hitting Vercel's 4.5MB cap.
        const visionPhasePatch = syncedContinuity
          ? {
              ...(nextArtStyle ? { artStyle: nextArtStyle } : {}),
              ...(nextArtStyleSpec ? { artStyleSpec: nextArtStyleSpec } : {}),
              ...(styleChanged ? { lookbook: null } : {}),
              characters: syncedContinuity.characters,
              references: syncedContinuity.references,
            }
          : undefined
        const resolvedRuntimeForSave =
          resolveBaselineRuntimeMinutes(activeVariant as Record<string, unknown> | undefined) ??
          estimatedRuntime
        const metadataPatch: Record<string, unknown> = {
          ...(nextArtStyle ? { artStyle: nextArtStyle } : {}),
          ...(nextArtStyleSpec ? { artStyleSpec: nextArtStyleSpec } : {}),
          blueprintInput: lastInput,
          filmTreatment: guide.filmTreatment,
          treatmentVariants: treatmentVariants,
          ...(visionPhasePatch ? { visionPhase: visionPhasePatch } : {}),
          ...(shouldSyncFoundation && normalizedActiveVariant && {
            filmTreatmentVariant: normalizedActiveVariant,
          }),
          beats: beatsView,
          ...(resolvedRuntimeForSave != null ? { estimatedRuntime: resolvedRuntimeForSave } : {}),
          audienceDefinition,
          blueprintAudienceResonance: savedBlueprintAR,
          ...(currentProject?.metadata?.contentIntent && {
            contentIntent: currentProject.metadata.contentIntent,
          }),
        }
        const blueprintData = {
          title: guide.title || 'Untitled Project',
          description: currentProject?.description ?? '',
          metadata: metadataPatch,
        }
        
        const res = await fetch(`/api/projects/${projectId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(blueprintData)
        })
        
        if (res.ok) {
          setIsSaved(true)
          setSaveError(false)
          console.log('[StudioPage] Auto-saved project')
        } else {
          console.error('[StudioPage] Auto-save failed:', res.status)
          setSaveError(true)
          toast.error(`Auto-save failed (HTTP ${res.status}). Click Save to retry.`)
        }
      } catch (error) {
        console.error('[StudioPage] Auto-save failed:', error)
        setSaveError(true)
      }
    }, 1500)
    
    // Cleanup on unmount
    return () => {
      if (autoSaveDebounceRef.current) {
        clearTimeout(autoSaveDebounceRef.current)
      }
    }
  }, [projectId, lastInput, variantsLastModified, guide.title, guide.filmTreatment, treatmentVariants, beatsView, estimatedRuntime, audienceDefinition, savedBlueprintAR, currentProject?.metadata])

  const startProgress = () => {
    setGenProgress(5)
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      setGenProgress((p) => (p < 90 ? p + Math.ceil(Math.random() * 4) : p))
    }, 700)
  }

  const stopProgress = () => {
    if (timerRef.current) clearInterval(timerRef.current)
    setGenProgress(100)
    setTimeout(() => setGenProgress(0), 600)
  }

  const [format, setFormat] = useState<'youtube'|'short_film'|'documentary'|'education'|'training'>('documentary')
  const [filmType, setFilmType] = useState<'short_film'|'featurette'|'feature_length'|'micro_short'|'epic'>('short_film')
  const [rigor] = useState<'fast'|'balanced'|'thorough'>('thorough')
  const [beatStructure, setBeatStructure] = useState<'three_act'|'save_the_cat'|'heros_journey'|'mini_doc'|'instructional'>(()=>{
    if (format==='documentary' || format==='youtube') return 'mini_doc'
    if (format==='education' || format==='training') return 'instructional'
    return 'three_act'
  })

  const lastInputRef = React.useRef<string>('')
  const beatsDataRef = React.useRef<any[]>([])

  return (
    <BlueprintTtsProvider>
    <div className="min-h-full">
      <TopProgressBar visible={isGen} progress={genProgress} />
      <BlueprintTtsProgressBar />
      <GeneratingOverlay visible={isGen} title={t('creatingConcept')} progress={genProgress} />
      
      <PanelGroup direction="horizontal" className="min-h-full">
        {/* Main Content Panel */}
        <Panel defaultSize={showSidePanel ? 75 : 100} minSize={50}>
          <div className="h-full p-4 lg:p-6 max-w-6xl mx-auto">
            {/* Vision-Style Premium Container */}
            <div className="relative rounded-3xl border border-slate-700/60 bg-gradient-to-b from-slate-950 via-slate-900 to-slate-900/60 overflow-hidden shadow-[0_25px_80px_rgba(8,8,20,0.55)]">
              {/* Left accent border - signature SceneFlow styling */}
              <div className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-sf-primary via-fuchsia-500 to-cyan-400 opacity-80" />
              
              {/* Header with backdrop blur */}
              <div className="px-6 py-4 border-b border-white/10 bg-slate-900/70 backdrop-blur rounded-t-3xl">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <h3 className="text-xl font-bold text-white">{t('title')}</h3>
                    {/* Series Episode Badge */}
                    {seriesContext && (
                      <a 
                        href={`/dashboard/series/${seriesContext.seriesId}`}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-r from-cyan-500/20 to-purple-500/20 border border-cyan-500/30 text-xs font-medium text-cyan-400 hover:bg-cyan-500/30 transition-colors"
                        title={t('partOfSeries', { series: seriesContext.seriesTitle })}
                      >
                        <Clapperboard className="w-3 h-3" />
                        <span>{t('episodeBadge', { number: seriesContext.episodeNumber })}</span>
                      </a>
                    )}
                    {/* Fixed-width slot: the three states have different label
                        widths, so rendering them inline shifted the whole header
                        every time the save status changed. */}
                    <span
                      className="text-xs min-w-[5.5rem] flex items-center gap-1"
                      aria-live="polite"
                    >
                      {saveError ? (
                        <span className="text-red-400 flex items-center gap-1">
                          {t('saveFailed')}
                        </span>
                      ) : !isSaved ? (
                        <span className="text-gray-500 flex items-center gap-1">
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          {t('saving')}
                        </span>
                      ) : projectId && !projectId.startsWith('new-project') ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          {t('saved')}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap justify-end">
                    {hasBlueprint && liveBlueprintCostEstimate && (
                      <button
                        type="button"
                        onClick={openBudgetPanel}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:border-cyan-500/40 hover:bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 transition-colors"
                        title={`Blueprint Cost & Scope Estimator • ${liveBlueprintCostEstimate.summary.clipLabel} • ${liveBlueprintCostEstimate.summary.chapterCount} ch / ${liveBlueprintCostEstimate.summary.totalScenes} sc / ${liveBlueprintCostEstimate.summary.totalShots} × ${liveBlueprintCostEstimate.summary.shotDurationSeconds}s (~${liveBlueprintCostEstimate.summary.totalMinutes} min)`}
                      >
                        <Calculator className="w-3.5 h-3.5 text-cyan-400" />
                        <span className="font-semibold text-white">
                          ~{liveBlueprintCostEstimate.totalEstimatedCredits.toLocaleString()} cr
                        </span>
                        <span className="text-emerald-300 font-medium hidden sm:inline">
                          (${liveBlueprintCostEstimate.totalEstimatedUsd.toFixed(2)})
                        </span>
                      </button>
                    )}
                    {hasBlueprint && (
                      <BlueprintResonanceStrip
                        progress={blueprintProgress}
                        onOpenResonance={openResonancePanel}
                        onImproveWeakest={() => {
                          window.dispatchEvent(new CustomEvent('blueprint:scroll-weakest'))
                        }}
                      />
                    )}
                    <Button
                      onClick={() => (showSidePanel ? closeSidePanel() : setShowSidePanel(true))}
                      variant="outline"
                      aria-pressed={showSidePanel}
                      className={cn(
                        'h-9 w-9 p-0 text-gray-300 hover:text-white border-slate-700',
                        showSidePanel && 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                      )}
                      title={showSidePanel ? t('hideSidePanel') : t('showSidePanel')}
                    >
                      {showSidePanel ? <PanelRightClose className="w-4 h-4" /> : <PanelRight className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>
              </div>
              
              {/* Content area with proper padding */}
              <div className="p-6 space-y-6">
                {hasBlueprint &&
                  Boolean(
                    (currentProject?.metadata as Record<string, any> | undefined)
                      ?.clientOrder?.isClientProject
                  ) && (
                    <ClientOrderStudioBanner
                      projectId={projectId}
                      treatment={
                        (activeTreatmentVariant ||
                          guide.treatmentVariants?.[0]) as
                          | Record<string, unknown>
                          | undefined
                      }
                      projectMetadata={
                        (currentProject?.metadata || null) as Record<
                          string,
                          unknown
                        > | null
                      }
                      shareUrl={shareUrl}
                      isSharing={isSharing}
                      isIllustratingBeats={isIllustratingBeats}
                      illustrateBeatsProgress={illustrateBeatsProgress}
                      onOpenBudgetTab={openBudgetPanel}
                      onAcceptAndShareBlueprint={async () => {
                        await handleShare({ clientMode: true })
                      }}
                      onIllustrateAllBeats={handleIllustrateAllBeats}
                      onStartProduction={handleRequestStartProduction}
                      onClientOrderUpdated={(nextClientOrder) => {
                        handleProjectMetadataPatched({
                          clientOrder: nextClientOrder,
                        })
                      }}
                    />
                  )}
                {hasBlueprint && (
                  <BlueprintNextStepBanner
                    progress={blueprintProgress}
                    checklist={checklist}
                    onAction={handleNextStepAction}
                    isStartingProduction={isStartingProduction}
                  />
                )}
                {refineDiffSummary.length > 0 && (
                  <BlueprintRefineDiffBanner
                    diffs={refineDiffSummary}
                    onDismiss={() => setRefineDiffSummary([])}
                    contentI18n={contentI18n}
                  />
                )}
                {/* Billboard Hero Image - shows when treatment exists */}
                {guide.treatmentVariants && guide.treatmentVariants.length > 0 && guide.treatmentVariants[0]?.title && (
                  <div data-blueprint-section="hero-image">
                    <TreatmentHeroImage
                      image={guide.treatmentVariants[0]?.heroImage || null}
                      title={heroTitle}
                      subtitle={heroSubtitle}
                      genre={heroGenre}
                      aspectRatio="2.39:1"
                      className="mb-6"
                      onRegenerate={() => setShowHeroPromptBuilder(true)}
                      onEditPrompt={() => {
                        // Open edit modal if hero image exists, otherwise open prompt builder
                        if (guide.treatmentVariants[0]?.heroImage?.url) {
                          setShowHeroEditModal(true)
                        } else {
                          setShowHeroPromptBuilder(true)
                        }
                      }}
                      onUpload={async (file) => {
                        setIsUploadingHero(true)
                        try {
                          const imageUrl = await uploadAssetViaAPI(file, projectId)
                          if (imageUrl) {
                            const currentVariants = useGuideStore.getState().guide.treatmentVariants || []
                            const selectedId = useGuideStore.getState().guide.selectedTreatmentId
                            const targetId = selectedId || currentVariants[0]?.id
                            const updatedVariants = currentVariants.map((v: any) =>
                              v.id === targetId
                                ? { ...v, heroImage: { url: imageUrl, status: 'ready' } }
                                : v
                            )
                            setTreatmentVariants(updatedVariants)
                            await persistBlueprintMetadata({ treatmentVariants: updatedVariants })
                            setHeroImageError(null)
                            const updatedVariant = updatedVariants.find((v: any) => v.id === targetId)
                            if (updatedVariant) {
                              await syncActiveBlueprintShare(updatedVariant as Record<string, unknown>)
                            }
                            const { toast } = await import('sonner')
                            toast.success(t('toast.heroUploaded'))
                          }
                        } catch (error) {
                          console.error('Upload error:', error)
                          const { toast } = await import('sonner')
                          toast.error(
                            error instanceof Error ? error.message : t('toast.heroUploadFailed')
                          )
                        } finally {
                          setIsUploadingHero(false)
                        }
                      }}
                      isGenerating={isGeneratingHeroImage}
                      isUploading={isUploadingHero}
                      error={heroImageError}
                    />
                  </div>
                )}

                {/* Empty Blueprint State - the Start Project dialog opens automatically;
                    this slim CTA is the fallback to reopen it after dismissal. */}
                {(!guide.treatmentVariants || guide.treatmentVariants.length === 0) && !isGen && (
                  <ProductEmptyState
                    icon={<Wand2 className="h-8 w-8 text-cyan-400" />}
                    title={t('empty.title')}
                    description={t('empty.description')}
                    accent="blueprint"
                    className="border-cyan-500/30 bg-gradient-to-br from-cyan-500/5 to-indigo-500/5"
                    actionLabel={t('empty.action')}
                    onAction={() => setShowReimaginDialog(true)}
                  />
                )}

                {/* Treatment Card */}
                <TreatmentCard
                  onOpenBlueprintRefine={openBlueprintRefineFromToolbar}
                  onShareBlueprint={handleShare}
                  isSharingBlueprint={isSharing}
                  shareUrl={shareUrl}
                  onStartProduction={handleRequestStartProduction}
                  isStartingProduction={isStartingProduction}
                  startProductionEnabled={checklist.blueprintGenerated}
                  onOpenCollaborate={openCollaboratePanel}
                  onOpenFoundation={openFoundationPanel}
                  onOpenRegenerate={() => setShowReimaginDialog(true)}
                  onArtStyleChange={handleBlueprintArtStyleChange}
                  projectFormat={currentProject?.metadata?.format ?? null}
                  projectId={projectId}
                  seriesContext={seriesContext}
                  sharedContinuitySource={sharedContinuitySource}
                  regenerateFallback={{
                    synopsis:
                      (currentProject?.metadata?.episodeSeed as { synopsis?: string } | undefined)
                        ?.synopsis ||
                      currentProject?.metadata?.blueprintPrimeInput ||
                      currentProject?.description,
                    genre: currentProject?.metadata?.genre || currentProject?.genre,
                    tone: currentProject?.metadata?.tone,
                    contentIntent: currentProject?.metadata?.contentIntent,
                  }}
                  contentI18n={contentI18n}
                />
              </div>
            </div>
          </div>
        </Panel>
        
        {/* Resize Handle */}
        {showSidePanel && (
          <>
            <PanelResizeHandle className="w-1.5 bg-gray-800/50 hover:bg-blue-500/50 transition-colors cursor-col-resize" />
            
            {/* Side Panel with Resonance & Collaboration Tabs */}
            <Panel defaultSize={25} minSize={20} maxSize={40}>
              <SidePanelTabs 
                onClose={closeSidePanel}
                sessionId={sessionId}
                shareToken={shareToken}
                shareUrl={shareUrl}
                onShare={handleShare}
                isSharing={isSharing}
                listenOnly={listenOnlyShare}
                onListenOnlyChange={setListenOnlyShare}
                collaborationTabSignal={collaborationTabSignal}
                resonanceTabSignal={resonanceTabSignal}
                foundationTabSignal={foundationTabSignal}
                budgetTabSignal={budgetTabSignal}
                projectMetadata={
                  (currentProject?.metadata || null) as Record<string, unknown> | null
                }
                onProjectMetadataPatched={handleProjectMetadataPatched}
                projectId={projectId}
                audienceDefinition={audienceDefinition}
                onAudienceDefinitionSave={handleAudienceDefinitionSave}
                onProceedToScripting={handleProceedToScripting}
                onAnalysisComplete={handleAnalysisComplete}
                savedBlueprintAR={savedBlueprintAR}
                legacyIntent={legacyARIntent}
                contentIntent={currentProject?.metadata?.contentIntent}
                onOpenBlueprintRefine={openBlueprintRefine}
                onScrollToSection={(section) => scrollToBlueprintSection(section)}
                contentI18n={contentI18n}
              />
            </Panel>
          </>
        )}
      </PanelGroup>
      
      {/* Structure Help Modal */}
      {showStructureHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowStructureHelp(false)}>
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-2xl mx-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-400" />
                {t('help.title')}
              </h3>
              <button onClick={() => setShowStructureHelp(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div className="space-y-4 text-gray-300">
              <p>{t('help.intro')}</p>
              <ul className="space-y-3">
                {(['reasoning', 'threeAct', 'characterDev', 'visualStyle', 'decisions'] as const).map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="w-4 h-4 text-green-500 mt-0.5 flex-shrink-0" />
                    <span>
                      {t.rich(`help.${item}`, {
                        strong: (chunks) => <strong>{chunks}</strong>,
                        em: (chunks) => <em>{chunks}</em>,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      
      {activeTreatmentVariant && (
        <BlueprintRefineDialog
          open={blueprintRefineOpen}
          variant={activeTreatmentVariant as any}
          onClose={() => {
            setBlueprintRefineOpen(false)
            setBlueprintRefineRecs(undefined)
            setBlueprintRefineTab(undefined)
            setBlueprintRefineIntent(undefined)
            setBlueprintRefineRewrite(false)
            blueprintRefineApplyExtraRef.current = null
          }}
          onMinimize={() => setBlueprintRefineOpen(false)}
          onRequestOpen={() => setBlueprintRefineOpen(true)}
          onApply={handleBlueprintRefineApply}
          onRefineApplied={handleBlueprintRefineApplied}
          projectId={projectId}
          resonanceRecommendations={blueprintRefineRecs}
          initialActiveTab={blueprintRefineTab}
          onRequestReanalyze={requestBlueprintReanalyze}
          contentIntent={currentProject?.metadata?.contentIntent}
          contentI18n={contentI18n}
          storyLocale={blueprintRefineStoryLocale}
          initialIntent={blueprintRefineIntent}
          rewriteToEnglish={blueprintRefineRewrite}
          audienceDefinition={audienceDefinition}
          onAudienceDefinitionChange={handleAudienceDefinitionSave}
        />
      )}

      {/* Blueprint Reimagine Dialog for initial generation */}
      <BlueprintReimaginDialog
        open={showFoundationReimagineDialog}
        onClose={() => {
          setShowFoundationReimagineDialog(false)
          setFoundationFocus(undefined)
          returnProductionProjectIdRef.current = null
        }}
        existingVariant={activeTreatmentVariant}
        focusField={foundationFocus}
        projectId={projectId}
        lockedBySeries={(() => {
          const meta = currentProject?.metadata as Record<string, unknown> | undefined
          return meta?.seriesId
            ? {
                seriesId: String(meta.seriesId),
                seriesTitle: meta.seriesTitle ? String(meta.seriesTitle) : undefined,
              }
            : null
        })()}
        fallback={{
          synopsis:
            (currentProject?.metadata?.episodeSeed as { synopsis?: string } | undefined)
              ?.synopsis ||
            currentProject?.metadata?.blueprintPrimeInput ||
            currentProject?.description,
          genre: currentProject?.metadata?.genre || currentProject?.genre,
          tone: currentProject?.metadata?.tone,
          contentIntent: currentProject?.metadata?.contentIntent,
        }}
        onGenerate={async (input, opts) => {
          setShowFoundationReimagineDialog(false)
          await handleGenerateBlueprint(input, {
            genre: opts?.genre,
            tone: opts?.tone,
            duration: opts?.duration,
            targetAudience: opts?.targetAudience,
            artStyle: opts?.artStyle,
            artStyleSpec: opts?.artStyleSpec,
            aspectRatio: opts?.aspectRatio,
            variantCount: 1,
            rigor: opts?.rigor,
            hasStoryDirections: opts?.hasStoryDirections,
            format: opts?.format,
            contentIntent: opts?.contentIntent,
          })
          const returnId = returnProductionProjectIdRef.current
          const latestVariant = useGuideStore.getState().guide.treatmentVariants?.[0]
          if (returnId && latestVariant) {
            await syncVariantToProductionProject(latestVariant as Record<string, unknown>, returnId)
          }
          returnProductionProjectIdRef.current = null
          setFoundationFocus(undefined)
        }}
      />

      <BlueprintReimaginDialog
        open={showReimaginDialog}
        onClose={() => setShowReimaginDialog(false)}
        projectId={projectId}
        defaultImportOpen={searchParams.get('import') === 'true'}
        lockedBySeries={(() => {
          const meta = currentProject?.metadata as Record<string, unknown> | undefined
          return meta?.seriesId
            ? {
                seriesId: String(meta.seriesId),
                seriesTitle: meta.seriesTitle ? String(meta.seriesTitle) : undefined,
              }
            : null
        })()}
        existingVariant={
          activeTreatmentVariant ||
          (currentProject?.metadata?.blueprintPrimeInput || currentProject?.metadata?.seriesId
            ? {
                synopsis:
                  (currentProject?.metadata?.episodeSeed as { synopsis?: string } | undefined)
                    ?.synopsis ||
                  currentProject?.metadata?.blueprintPrimeInput ||
                  currentProject?.description ||
                  '',
                logline: (currentProject?.metadata?.episodeSeed as { logline?: string } | undefined)
                  ?.logline,
                genre: currentProject?.genre || currentProject?.metadata?.genre,
                tone: currentProject?.metadata?.tone,
                contentIntent: currentProject?.metadata?.contentIntent,
                artStyle: resolveSeriesArtStyle({ metadata: currentProject?.metadata }),
                aspectRatio:
                  currentProject?.metadata?.aspectRatio ||
                  currentProject?.metadata?.visionPhase?.generationSettings?.aspectRatio,
                audienceDefinition: currentProject?.metadata?.audienceDefinition,
                target_audience:
                  currentProject?.metadata?.targetAudience || currentProject?.target_audience,
              }
            : null)
        }
        fallback={{
          synopsis:
            (currentProject?.metadata?.episodeSeed as { synopsis?: string } | undefined)
              ?.synopsis ||
            currentProject?.metadata?.blueprintPrimeInput ||
            currentProject?.description,
          genre: currentProject?.metadata?.genre || currentProject?.genre,
          tone: currentProject?.metadata?.tone,
          contentIntent: currentProject?.metadata?.contentIntent,
        }}
        initialIdea={
          currentProject?.metadata?.blueprintPrimeInput
            ? {
                logline: currentProject.metadata.blueprintPrimeInput,
                synopsis: currentProject.metadata.blueprintPrimeInput,
                genre: currentProject.genre || currentProject.metadata.genre,
              }
            : undefined
        }
        onGenerate={async (input, opts) => {
          setShowReimaginDialog(false)
          // Forward dialog options to enable API optimizations (reduced variants, skip core concept)
          await handleGenerateBlueprint(input, {
            genre: opts?.genre,
            tone: opts?.tone,
            duration: opts?.duration,
            targetAudience: opts?.targetAudience,
            artStyle: opts?.artStyle,
            artStyleSpec: opts?.artStyleSpec,
            aspectRatio: opts?.aspectRatio,
            variantCount: opts?.variantCount,
            rigor: opts?.rigor,
            hasStoryDirections: opts?.hasStoryDirections,
            generateThreeDirections: opts?.generateThreeDirections,
            format: opts?.format,
            contentIntent: opts?.contentIntent,
          })
        }}
      />

      {/* Hero Image Prompt Drawer (legacy) */}
      {guide.treatmentVariants && guide.treatmentVariants[0] && (
        <ThumbnailPromptDrawer
          open={showPromptDrawer}
          onClose={() => setShowPromptDrawer(false)}
          treatmentVariant={guide.treatmentVariants[0]}
          onThumbnailGenerated={async (customPrompt) => {
            setShowPromptDrawer(false)
            await generateHeroImage(guide.treatmentVariants[0], true, customPrompt)
          }}
        />
      )}
      
      {/* Hero Image Prompt Builder Dialog - with reference library integration */}
      {guide.treatmentVariants && guide.treatmentVariants[0] && (
        <HeroImagePromptBuilder
          open={showHeroPromptBuilder}
          onClose={() => setShowHeroPromptBuilder(false)}
          treatment={{
            title:
              (activeTreatmentVariant as any)?.title ||
              guide.treatmentVariants[0]?.title ||
              guide.title ||
              t('untitled'),
            logline:
              (activeTreatmentVariant as any)?.logline ??
              guide.treatmentVariants[0]?.logline,
            synopsis:
              (activeTreatmentVariant as any)?.synopsis ||
              (activeTreatmentVariant as any)?.content ||
              guide.treatmentVariants[0]?.synopsis ||
              guide.treatmentVariants[0]?.content,
            genre:
              (activeTreatmentVariant as any)?.genre ??
              guide.treatmentVariants[0]?.genre,
            setting:
              (activeTreatmentVariant as any)?.setting ??
              guide.treatmentVariants[0]?.setting,
            tone:
              (activeTreatmentVariant as any)?.tone ??
              guide.treatmentVariants[0]?.tone,
            themes:
              (activeTreatmentVariant as any)?.themes ??
              guide.treatmentVariants[0]?.themes,
            visual_style:
              (activeTreatmentVariant as any)?.visual_style ||
              (activeTreatmentVariant as any)?.visualStyle ||
              guide.treatmentVariants[0]?.visual_style ||
              guide.treatmentVariants[0]?.visualStyle,
            artStyle:
              (activeTreatmentVariant as any)?.artStyle ??
              guide.treatmentVariants[0]?.artStyle,
            aspectRatio:
              (activeTreatmentVariant as any)?.aspectRatio ??
              guide.treatmentVariants[0]?.aspectRatio,
            protagonist:
              (activeTreatmentVariant as any)?.protagonist ??
              guide.treatmentVariants[0]?.protagonist,
            antagonist:
              (activeTreatmentVariant as any)?.antagonist ??
              guide.treatmentVariants[0]?.antagonist,
            opening_hook:
              (activeTreatmentVariant as any)?.opening_hook ??
              guide.treatmentVariants[0]?.opening_hook,
            beats:
              (activeTreatmentVariant as any)?.beats ||
              guide.treatmentVariants[0]?.beats ||
              beatsView,
            act_breakdown:
              (activeTreatmentVariant as any)?.act_breakdown ??
              guide.treatmentVariants[0]?.act_breakdown,
            character_descriptions:
              (activeTreatmentVariant as any)?.character_descriptions ??
              guide.treatmentVariants[0]?.character_descriptions,
            scene_descriptions:
              (activeTreatmentVariant as any)?.scene_descriptions ??
              guide.treatmentVariants[0]?.scene_descriptions,
            prop_descriptions:
              (activeTreatmentVariant as any)?.prop_descriptions ??
              guide.treatmentVariants[0]?.prop_descriptions,
          }}
          availableCharacters={resolvedHeroContinuity.cast.map((c) => ({
            id: c.id,
            name: c.name,
            description: c.description,
            referenceImage: c.referenceImage,
            appearanceDescription: c.appearance,
            appearance: c.appearance,
            ethnicity: c.ethnicity,
            role: c.role,
            defaultWardrobe: c.defaultWardrobe,
            wardrobeAccessories: c.wardrobeAccessories,
            keyFeature: c.keyFeature,
            hairStyle: c.hairStyle,
            hairColor: c.hairColor,
            eyeColor: c.eyeColor,
            expression: c.expression,
            build: c.build,
            externalGoal: c.externalGoal,
            internalNeed: c.internalNeed,
            fatalFlaw: c.fatalFlaw,
            arcStartingState: c.arcStartingState,
            isSharedFromSeries: c.isSharedFromSeries,
          }))}
          sceneReferences={resolvedHeroContinuity.locations.map((loc, idx) => ({
            id: loc.id || `loc-${idx}`,
            name: loc.name,
            description: [loc.location, loc.atmosphere, loc.furniture_props]
              .filter(Boolean)
              .join('. '),
            location: loc.location,
            atmosphere: loc.atmosphere,
            furniture_props: loc.furniture_props,
            imageUrl: loc.referenceImage || '',
            type: 'scene' as const,
            isSharedFromSeries: loc.isSharedFromSeries,
          }))}
          objectReferences={resolvedHeroContinuity.props.map((prop, idx) => ({
            id: prop.id || `prop-${idx}`,
            name: prop.name,
            description: [
              prop.description,
              prop.significance ? `Significance: ${prop.significance}` : '',
            ]
              .filter(Boolean)
              .join(' — '),
            significance: prop.significance,
            importance: prop.importance,
            category: prop.category,
            imageUrl: prop.referenceImage || '',
            type: 'object' as const,
            isSharedFromSeries: prop.isSharedFromSeries,
          }))}
          onGenerateImage={async (promptData) => {
            setShowHeroPromptBuilder(false)
            // Generate hero image with the structured prompt data & Continuity Library references
            await generateHeroImage(
              activeTreatmentVariant || guide.treatmentVariants[0],
              true,
              promptData
            )
          }}
          isGenerating={isGeneratingHeroImage}
        />
      )}
      
      {/* Hero Image Edit Modal - AI-powered editing with identity preservation */}
      {guide.treatmentVariants && guide.treatmentVariants[0]?.heroImage?.url && (
        <ImageEditModal
          open={showHeroEditModal}
          onOpenChange={setShowHeroEditModal}
          imageUrl={guide.treatmentVariants[0].heroImage.url}
          imageType="scene"
          title={t('editHeroImage', { title: guide.treatmentVariants[0]?.title || t('untitled') })}
          onSave={(newImageUrl) => {
            // Update the hero image with the edited version
            const currentVariants = useGuideStore.getState().guide.treatmentVariants || []
            const updatedVariants = currentVariants.map((v: any, idx: number) => 
              idx === 0 ? { ...v, heroImage: { ...v.heroImage, url: newImageUrl, status: 'ready' } } : v
            )
            setTreatmentVariants(updatedVariants)
            setShowHeroEditModal(false)
          }}
        />
      )}

      <StartProductionDialog
        open={showPreflight}
        onOpenChange={(open) => {
          if (!open) cancelStartProduction()
        }}
        gate={pendingGate}
        isStarting={isStartingProduction}
        onConfirm={confirmStartProduction}
        onCancel={cancelStartProduction}
        estimatedCredits={liveBlueprintCostEstimate?.totalEstimatedCredits}
        lockedBudgetCredits={
          Number((currentProject?.metadata as Record<string, any> | undefined)?.creditsBudget || 0) ||
          undefined
        }
      />

      <BlueprintOnboarding />
    </div>
    </BlueprintTtsProvider>
  );
}

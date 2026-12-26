/**
 * useVideoQueue Hook - Batch Video Rendering Queue Manager
 * 
 * Manages the video generation queue for Director's Console.
 * Supports two rendering modes:
 * - approved_only: Only renders segments explicitly approved by user
 * - all: Renders all segments, using auto-drafts for unreviewed items
 * 
 * Features:
 * - Queue state management with segment configs
 * - Progress tracking during batch rendering
 * - Rate limiting between API calls (500ms delay)
 * - Error handling and retry support
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 */

import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { toast } from 'sonner'
import { CONCURRENCY_DEFAULTS } from '@/lib/utils/concurrent-processor'
import { computeSteppedDownConcurrency, isRateLimitError } from '@/lib/utils/adaptive-concurrency'
import { fullJitterDelayMs } from '@/lib/utils/retry'
import type { 
  SceneSegment, 
  VideoGenerationConfig,
  DirectorQueueItem,
  BatchRenderOptions,
  VideoGenerationMethod,
} from '@/components/vision/scene-production/types'
import type { SegmentGuideContext, SegmentConfigResult } from '@/lib/vision/segmentConfigBuilder'
import { resolveEffectiveStartFrameUrl, resolveF2VFrameUrls, shouldAttachBeatStartFrame } from '@/lib/vision/segmentConfigBuilder'
import { deriveClipQueueStatus } from '@/lib/storyboard/mediaVersions'
import { DEFAULT_VEO_CLIP_DURATION, MAX_OMNI_VIDEO_CLIP_SECONDS } from '@/lib/config/modelConfig'
import {
  claimNextRunnableVideoIndex,
  isVeoChainContinuation,
  resolvePriorChainLastFrameUrl,
  resolveVeoRefForExtension,
} from '@/lib/video/veoChainQueue'
import { normalizeReferenceImages } from '@/lib/video/normalizeReferenceImages'
import type {
  VideoQueueRunReporter,
  VideoRunItem,
  VideoRunItemStatus,
} from '@/lib/video/videoQueueRunReport'

/** Allow up to 3 rate-limit cooldown requeues per beat across a batch before failing. */
const MAX_RATE_LIMIT_REQUEUES_PER_BEAT = 3
const VIDEO_ROLLING_WINDOW_MS = 60_000
const VIDEO_BURST_ALLOWANCE = 3
const VIDEO_ROLLING_RPM_CAP = 5

export interface VideoQueueState {
  /** All queue items with their configs */
  queue: DirectorQueueItem[]
  /** Whether batch rendering is in progress */
  isRendering: boolean
  /** Current rendering progress (0-100) */
  progress: number
  /** Currently rendering segment ID */
  currentSegmentId: string | null
  /** Count of completed segments */
  completedCount: number
  /** Count of failed segments */
  failedCount: number
  /** Whether queue is paused due to rate limiting */
  isRateLimitPaused: boolean
  /** Seconds remaining until rate limit pause ends */
  rateLimitCountdown: number
  /** Whether segment video prompts/configs are currently rebuilding after a direction or beat update */
  isUpdatingPrompts: boolean
}

export interface BatchRenderOptionsWithOverrides extends BatchRenderOptions {
  /** Override configs for specific segments - bypasses React state async timing issues */
  overrideConfigs?: Map<string, VideoGenerationConfig>
  /** Number of concurrent generation tasks (defaults to 1) */
  concurrency?: number
}

export interface VideoQueueActions {
  /** Update config for a specific segment */
  updateConfig: (segmentId: string, config: VideoGenerationConfig) => void
  /** Mark a segment as approved */
  approveSegment: (segmentId: string) => void
  /** Process the queue with specified options */
  processQueue: (options: BatchRenderOptionsWithOverrides) => Promise<void>
  /** Cancel ongoing batch rendering */
  cancelRendering: () => void
  /** Reset queue to auto-drafted state */
  resetQueue: () => void
  /** Get queue item by segment ID */
  getQueueItem: (segmentId: string) => DirectorQueueItem | undefined
}

export interface UseVideoQueueReturn extends VideoQueueState, VideoQueueActions {}

let cachedBuildSegmentConfigsMap:
  | typeof import('@/lib/vision/segmentConfigBuilder').buildSegmentConfigsMap
  | null = null

/**
 * Hook to manage video rendering queue for Director's Console
 */
export function useVideoQueue(
  segments: SceneSegment[],
  sceneId: string,
  sceneImageUrl?: string,
  onGenerate?: (
    sceneId: string,
    segmentId: string,
    mode: 'T2V' | 'I2V' | 'T2I' | 'UPLOAD',
    options?: {
      startFrameUrl?: string
      endFrameUrl?: string
      sourceVideoUrl?: string
      prompt?: string
      negativePrompt?: string
      duration?: number
      aspectRatio?: '16:9' | '9:16'
      resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
      frameRate?: 24 | 30
      thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high'
      omniMultiShot?: boolean
      preferOmni?: boolean
      generationMethod?: VideoGenerationMethod
      guidePrompt?: string
      previousSegmentVeoRef?: string
      previousSegmentLastFrameUrl?: string
      endFrameUrl?: string
      referenceImages?: Array<{ url: string; type?: 'style' | 'character'; name?: string; role?: string }> | string[]
      qualityTier?: 'fast' | 'premium'
      apiPromptOverride?: string
      allowPolicyFallback?: boolean
      videoProvider?: 'kling' | 'vertex' | 'aggregator'
      videoModel?: string
      klingModel?: string
      klingQuality?: 'std' | 'pro' | '4k'
      cfgScale?: number
      sound?: boolean
      watermarkEnabled?: boolean
      elementIds?: string[]
      voiceList?: Array<{ voice_id: string; name?: string }>
      multiShot?: boolean
      shotType?: 'customize' | 'intelligence'
      multiPrompt?: Array<{ index: number; prompt: string; duration: string | number }>
      preset?: string
      allowVeoFallback?: boolean
      expressMode?: boolean
      useBeatFrameAsStart?: boolean
      clipLanguage?: string
      includeCaptions?: boolean
      i2vPromptMode?: import('@/lib/vision/ftvPromptNormalize').I2VPromptMode
    }
  ) => Promise<void>,
  segmentGuideContext?: SegmentGuideContext,
  /** Fresh segment list after each generate (for EXT veoVideoRef handoff). */
  getSegments?: () => SceneSegment[],
  defaultAspectRatio: '16:9' | '9:16' | '1:1' | '4:3' = '16:9',
  /**
   * Report the run to an owner that outlives this hook. The batch keeps going
   * when the console unmounts, so the record of it has to live elsewhere.
   */
  runReport?: {
    sceneLabel: string
    onReport: VideoQueueRunReporter
  }
): UseVideoQueueReturn {
  // QUARANTINE GUARD: Delay initialization by one frame to let module graph settle
  // This prevents TDZ errors from rapid re-renders during initial mount
  const [isReady, setIsReady] = useState(false)
  // Local state for user-modified configs (declared before effects to prevent TDZ errors)
  const [userConfigs, setUserConfigs] = useState<Map<string, VideoGenerationConfig>>(new Map())
  
  useEffect(() => {
    // Delay by one frame using requestAnimationFrame to ensure all modules are fully evaluated
    // This breaks the synchronous execution that triggers TDZ errors
    const rafId = requestAnimationFrame(() => {
      setIsReady(true)
    })
    return () => cancelAnimationFrame(rafId)
  }, [])

  // Dynamically import segment config builder in a separate chunk — static import of
  // useSegmentConfig in the same webpack bundle as DirectorConsole causes TDZ crashes
  // ('Cannot access tO/tz before initialization') when the queue first builds.
  const [configsMap, setConfigsMap] = useState<Map<string, SegmentConfigResult>>(new Map())
  const [configsReady, setConfigsReady] = useState(false)
  const [settledConfigSignature, setSettledConfigSignature] = useState<string>('')
  const lastAutoPromptBySegmentRef = useRef<Map<string, string>>(new Map())
  const latestInputsRef = useRef({
    segments,
    sceneImageUrl,
    segmentGuideContext,
    defaultAspectRatio,
  })
  latestInputsRef.current = {
    segments,
    sceneImageUrl,
    segmentGuideContext,
    defaultAspectRatio,
  }

  const configInputSignature = useMemo(() => {
    const rawBeats = Array.isArray((segmentGuideContext?.fullScene as any)?.beats)
      ? ((segmentGuideContext?.fullScene as any).beats as Array<Record<string, any>>)
      : []
    const chars = Array.isArray(segmentGuideContext?.projectCharacters)
      ? segmentGuideContext.projectCharacters
      : []
    const locs = Array.isArray(segmentGuideContext?.locationReferences)
      ? segmentGuideContext.locationReferences
      : []
    const objs = Array.isArray(segmentGuideContext?.objectReferences)
      ? segmentGuideContext.objectReferences
      : []
    return JSON.stringify({
      sceneImageUrl: sceneImageUrl || '',
      defaultAspectRatio,
      charRefs: chars.map((c: any) => `${c?.id || c?.name || ''}:${c?.referenceImage || ''}:${(c?.wardrobes || []).length}`),
      locRefs: locs.map((l: any) => `${l?.id || l?.location || l?.name || ''}:${l?.imageUrl || ''}`),
      objRefs: objs.map((o: any) => `${o?.id || o?.name || ''}:${o?.imageUrl || ''}`),
      segments: (segments || []).map((s) => ({
        id: s.segmentId,
        beatId: (s as any).beatId || '',
        generatedPrompt: s.generatedPrompt || '',
        videoPrompt: (s as any).videoPrompt || '',
        userEditedPrompt: s.userEditedPrompt || '',
        userInstruction: s.userInstruction || '',
        startFrameUrl: s.startFrameUrl || s.references?.startFrameUrl || '',
        endFrameUrl: s.endFrameUrl || s.references?.endFrameUrl || '',
        userDurationSeconds: s.userDurationSeconds ?? null,
      })),
      beats: rawBeats.map((b) => ({
        id: b?.beatId || b?.id || '',
        updatedAt: b?.beatDirection?.updatedAt || '',
        policyCompliance: Boolean(b?.beatDirection?.policyCompliance),
        physicalRealism: Boolean(b?.beatDirection?.physicalRealism),
        dirVideoPrompt: b?.beatDirection?.videoPrompt || '',
        dirFramePrompt: b?.beatDirection?.framePrompt || '',
        castInFrame: b?.beatDirection?.castInFrame || null,
        keyProps: b?.beatDirection?.keyProps || null,
        blocking: b?.beatDirection?.blocking || '',
        frozenMoment: b?.beatDirection?.frozenMoment || '',
        shotType: b?.beatDirection?.shotType || '',
        refSelection: b?.referenceSelection || null,
        videoPrompt: b?.videoPrompt || '',
        stillPrompt: b?.storyboardImagePrompt || '',
        startUrl: b?.storyboardStartImageUrl || b?.storyboardImageUrl || '',
        endUrl: b?.storyboardEndImageUrl || '',
        line: b?.line || '',
        action: b?.actionDescription || '',
      })),
    })
  }, [
    segments,
    sceneImageUrl,
    segmentGuideContext?.fullScene,
    segmentGuideContext?.projectCharacters,
    segmentGuideContext?.locationReferences,
    segmentGuideContext?.objectReferences,
    defaultAspectRatio,
  ])

  useEffect(() => {
    if (!isReady) {
      setConfigsMap(new Map())
      setConfigsReady(false)
      return
    }

    const applyBuilder = (
      buildSegmentConfigsMap: typeof import('@/lib/vision/segmentConfigBuilder').buildSegmentConfigsMap
    ) => {
      const current = latestInputsRef.current
      const nextMap = buildSegmentConfigsMap(
        current.segments,
        current.sceneImageUrl,
        current.segmentGuideContext,
        current.defaultAspectRatio
      )
      setConfigsMap(nextMap)

      const changedAutoPrompts = new Map<
        string,
        { config: SegmentConfigResult['config']; promptChanged: boolean; refsChanged: boolean }
      >()
      nextMap.forEach((res, segId) => {
        const refSig = (res.config.referenceImages || [])
          .map((r) => `${r.type}:${r.name || ''}:${r.url}`)
          .join('|')
        const nextAutoSig = `${res.config.prompt || ''}@@${refSig}`
        const prevAutoSig = lastAutoPromptBySegmentRef.current.get(segId)
        if (prevAutoSig !== undefined && prevAutoSig !== nextAutoSig) {
          const [prevPrompt = '', prevRefs = ''] = prevAutoSig.split('@@')
          changedAutoPrompts.set(segId, {
            config: res.config,
            promptChanged: prevPrompt !== (res.config.prompt || ''),
            refsChanged: prevRefs !== refSig,
          })
        }
        lastAutoPromptBySegmentRef.current.set(segId, nextAutoSig)
      })

      if (changedAutoPrompts.size > 0) {
        setUserConfigs((prev) => {
          if (prev.size === 0) return prev
          let mutated = false
          const next = new Map(prev)
          changedAutoPrompts.forEach(({ config: freshAutoCfg, promptChanged, refsChanged }, segId) => {
            const existing = next.get(segId)
            if (!existing) return
            const seg = current.segments.find((s) => s.segmentId === segId)
            const canSyncPrompt = !existing.useCustomApiPrompt && !seg?.userEditedPrompt?.trim()
            const nextEntry: VideoGenerationConfig = { ...existing }
            let entryChanged = false
            if (promptChanged && canSyncPrompt) {
              nextEntry.prompt = freshAutoCfg.prompt
              nextEntry.visualPrompt = freshAutoCfg.visualPrompt || existing.visualPrompt
              nextEntry.motionPrompt = freshAutoCfg.motionPrompt || existing.motionPrompt
              nextEntry.guidePrompt = freshAutoCfg.guidePrompt || existing.guidePrompt
              entryChanged = true
            }
            if (refsChanged && freshAutoCfg.referenceImages) {
              nextEntry.referenceImages = freshAutoCfg.referenceImages
              if (existing.mode === 'T2V' && freshAutoCfg.mode === 'REF' && freshAutoCfg.referenceImages.length > 0) {
                nextEntry.mode = 'REF'
              }
              entryChanged = true
            }
            if (entryChanged) {
              next.set(segId, nextEntry)
              mutated = true
            }
          })
          return mutated ? next : prev
        })
      }

      setConfigsReady(true)
      setSettledConfigSignature(configInputSignature)
    }

    if (cachedBuildSegmentConfigsMap) {
      applyBuilder(cachedBuildSegmentConfigsMap)
      return
    }

    let cancelled = false
    import('@/lib/vision/segmentConfigBuilder')
      .then(({ buildSegmentConfigsMap }) => {
        cachedBuildSegmentConfigsMap = buildSegmentConfigsMap
        if (cancelled) return
        applyBuilder(buildSegmentConfigsMap)
      })
      .catch((err) => {
        console.error('[useVideoQueue] Failed to load segment config builder:', err)
        if (!cancelled) {
          setConfigsMap(new Map())
          setConfigsReady(true)
          setSettledConfigSignature(configInputSignature)
        }
      })

    return () => {
      cancelled = true
    }
  }, [isReady, configInputSignature])

  const isUpdatingPrompts = !isReady || !configsReady || settledConfigSignature !== configInputSignature
  
  // Refresh cached user configs when live beat start frames change
  useEffect(() => {
    if (!configsReady || !segmentGuideContext?.fullScene) return
    setUserConfigs((prev) => {
      let changed = false
      const next = new Map(prev)
      for (const seg of segments) {
        const liveStart = resolveEffectiveStartFrameUrl(
          seg,
          segmentGuideContext.fullScene,
          sceneImageUrl
        )
        const existing = next.get(seg.segmentId)
        if (
          existing &&
          liveStart &&
          shouldAttachBeatStartFrame(existing) &&
          existing.startFrameUrl !== liveStart
        ) {
          next.set(seg.segmentId, { ...existing, startFrameUrl: liveStart })
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [segments, segmentGuideContext?.fullScene, sceneImageUrl, configsReady])
  
  // Rendering state
  const [isRendering, setIsRendering] = useState(false)
  const [progress, setProgress] = useState(0)
  const [currentSegmentId, setCurrentSegmentId] = useState<string | null>(null)
  const [completedCount, setCompletedCount] = useState(0)
  const [failedCount, setFailedCount] = useState(0)
  const [isRateLimitPaused, setIsRateLimitPaused] = useState(false)
  const [rateLimitCountdown, setRateLimitCountdown] = useState(0)

  // Cancellation lives in a ref, not state: the worker loop closed over the
  // state value as it stood when processQueue was built, so a mid-run Cancel
  // never reached the loop it was meant to stop.
  const cancelRequestedRef = useRef(false)
  const renderingRef = useRef(false)

  // Reporting goes through refs so the loop keeps reporting after a re-render
  // hands it a new callback, and after the console that owns it unmounts.
  const runReportRef = useRef(runReport)
  useEffect(() => {
    runReportRef.current = runReport
  }, [runReport])
  
  // Content hash to prevent redundant queue rebuilds during render loops
  // This compares actual segment content, not just array references
  const lastContentHashRef = useRef<string>('')
  const lastQueueRef = useRef<DirectorQueueItem[]>([])
  
  // Build queue from segments and configs
  const queue = useMemo<DirectorQueueItem[]>(() => {
    // QUARANTINE: Skip all processing until module graph has settled
    // This is the critical guard that prevents TDZ errors during rapid initial renders
    if (!isReady || !configsReady) {
      return []
    }

    // Early return empty array for empty segments to avoid expensive processing
    if (!segments || segments.length === 0) {
      return []
    }
    
    // CONTENT HASH GUARD: Prevent render loop by checking actual content, not references
    // This stops the cascade where new Map/array references trigger infinite re-renders
    const contentHash = JSON.stringify({
      segments: segments.map((s) => ({
        id: s.segmentId,
        status: s.status,
        asset: s.activeAssetUrl?.slice(-20), // Last 20 chars of URL for change detection
        take: `${s.currentTakeId || ''}:${(s.takes || []).map((take) => `${take.id}:${take.resolution || ''}:${take.qualityTier || ''}`).join('|')}`,
        langTakes: Object.entries(s.languageVersions || {})
          .map(([lang, set]) => `${lang}:${set.currentTakeId || ''}:${(set.takes || []).map((t) => t.id).join(',')}`)
          .join(';'),
        resolution: s.resolution,
        qualityTier: s.qualityTier,
        prompt: s.generatedPrompt,
        videoPrompt: (s as any).videoPrompt,
        userEditedPrompt: s.userEditedPrompt,
        userDurationSeconds: s.userDurationSeconds ?? null,
      })),
      autoConfigs: Array.from(configsMap.entries()).map(([id, res]) => ({
        id,
        mode: res.config.mode,
        duration: res.config.duration,
        userDurationOverride: Boolean(res.config.userDurationOverride),
        prompt: res.config.prompt,
        start: res.config.startFrameUrl?.slice(-20),
        end: res.config.endFrameUrl?.slice(-20),
        refs: (res.config.referenceImages || []).map((r) => `${r.type}:${r.name || ''}:${r.url.slice(-20)}`).join('|'),
      })),
      userConfigs: Array.from(userConfigs.entries()).map(([id, cfg]) => ({
        id,
        mode: cfg.mode,
        resolution: cfg.resolution,
        qualityTier: cfg.qualityTier,
        videoProvider: cfg.videoProvider,
        approvalStatus: cfg.approvalStatus,
        duration: cfg.duration,
        userDurationOverride: Boolean(cfg.userDurationOverride),
        prompt: cfg.prompt,
        refs: (cfg.referenceImages || []).map((r) => `${r.type}:${r.name || ''}:${r.url.slice(-20)}`).join('|'),
      })),
    })
    
    if (contentHash === lastContentHashRef.current && lastQueueRef.current.length > 0) {
      // Content hasn't changed - return cached queue to break render loop
      return lastQueueRef.current
    }
    
    // Content has changed - update hash and proceed with rebuild
    lastContentHashRef.current = contentHash
    
    // Filter out any undefined or invalid segments
    const validSegments = segments.filter((s): s is SceneSegment => 
      s != null && typeof s.segmentId === 'string'
    )
    
    // Log only when actually rebuilding (not during loop iterations)
    console.log('[useVideoQueue] Building queue from segments:', validSegments.length)
    
    const result = validSegments.map((segment) => {
      const autoConfig = configsMap.get(segment.segmentId)
      const userConfig = userConfigs.get(segment.segmentId)
      
      const videoAspect =
        defaultAspectRatio === '1:1' || defaultAspectRatio === '4:3'
          ? '16:9'
          : defaultAspectRatio

      // Prefer user config over auto config, while syncing fresh auto-generated direction prompts
      // when the segment does not have a manual userEditedPrompt override.
      let config = userConfig || autoConfig?.config || {
        mode: 'T2V' as VideoGenerationMethod,
        prompt: '',
        motionPrompt: '',
        visualPrompt: '',
        negativePrompt: segment.negativePrompt?.trim() || '',
        aspectRatio: videoAspect,
        resolution: '720p' as const,
        duration: segment.userDurationSeconds ?? MAX_OMNI_VIDEO_CLIP_SECONDS,
        ...(segment.userDurationSeconds ? { userDurationOverride: true } : {}),
        startFrameUrl: null,
        endFrameUrl: null,
        sourceVideoUrl: null,
        approvalStatus: 'auto-ready' as const,
        confidence: 50,
      }

      if (
        userConfig &&
        autoConfig?.config?.prompt &&
        !segment.userEditedPrompt?.trim() &&
        !userConfig.useCustomApiPrompt &&
        userConfig.prompt !== autoConfig.config.prompt &&
        !userConfig.prompt?.startsWith(autoConfig.config.prompt)
      ) {
        config = {
          ...config,
          prompt: autoConfig.config.prompt,
          visualPrompt: autoConfig.config.visualPrompt || config.visualPrompt,
          motionPrompt: autoConfig.config.motionPrompt || config.motionPrompt,
          guidePrompt: autoConfig.config.guidePrompt || config.guidePrompt,
        }
      }

      if (userConfig && autoConfig?.config?.referenceImages?.length) {
        const userRefSig = (config.referenceImages || [])
          .map((r) => `${r.type}:${r.name || ''}:${r.url}`)
          .join('|')
        const autoRefSig = autoConfig.config.referenceImages
          .map((r) => `${r.type}:${r.name || ''}:${r.url}`)
          .join('|')
        if (userRefSig !== autoRefSig) {
          config = {
            ...config,
            referenceImages: autoConfig.config.referenceImages,
            mode:
              config.mode === 'T2V' && autoConfig.config.mode === 'REF'
                ? 'REF'
                : config.mode,
          }
        }
      }
      
      const liveStartFrameUrl = resolveEffectiveStartFrameUrl(
        segment,
        segmentGuideContext?.fullScene,
        sceneImageUrl
      )
      if (liveStartFrameUrl && shouldAttachBeatStartFrame(config)) {
        config = { ...config, startFrameUrl: liveStartFrameUrl }
      }
      
      // A stored take or video URL counts as complete even if segment.status was cleared.
      // GENERATING stays rendering so an in-progress retake is not hidden by older takes.
      const status = deriveClipQueueStatus(segment, config.approvalStatus)
      
      return {
        segmentId: segment.segmentId,
        sequenceIndex: segment.sequenceIndex,
        config,
        thumbnailUrl: liveStartFrameUrl || sceneImageUrl || null,
        status,
        error: segment.errorMessage,
      }
    }).sort((a, b) => a.sequenceIndex - b.sequenceIndex)
    
    // Cache the result to return on subsequent render loop iterations
    lastQueueRef.current = result
    return result
  }, [isReady, configsReady, segments, configsMap, userConfigs, sceneImageUrl, segmentGuideContext, defaultAspectRatio])
  
  // Update config for a segment
  const updateConfig = useCallback((segmentId: string, config: VideoGenerationConfig) => {
    setUserConfigs((prev) => {
      const next = new Map(prev)
      next.set(segmentId, config)
      return next
    })
  }, [])
  
  // Mark segment as approved
  const approveSegment = useCallback((segmentId: string) => {
    setUserConfigs((prev) => {
      const next = new Map(prev)
      const existing = next.get(segmentId) || configsMap.get(segmentId)?.config
      if (existing) {
        next.set(segmentId, {
          ...existing,
          approvalStatus: 'user-approved',
        })
      }
      return next
    })
  }, [configsMap])
  
  // Get queue item by ID
  const getQueueItem = useCallback((segmentId: string): DirectorQueueItem | undefined => {
    return queue.find((item) => item.segmentId === segmentId)
  }, [queue])
  
  // Process the queue
  const processQueue = useCallback(async (options: BatchRenderOptionsWithOverrides) => {
    if (!onGenerate) {
      toast.error('Video generation handler not available')
      return
    }
    
    if (renderingRef.current) {
      toast.info('A video generation is already running. Wait for it to finish.')
      return
    }

    const { mode, priority, delayBetween, selectedIds, overrideConfigs, clipLanguage } = options
    const concurrency = Math.min(
      options.concurrency || 1,
      CONCURRENCY_DEFAULTS.VIDEO_GENERATION
    )
    
    // Filter queue based on mode
    let itemsToProcess = queue.filter((item) => {
      // Skip actively rendering
      if (item.status === 'rendering') {
        return false
      }
      
      // For 'selected' mode: only render explicitly selected segments
      if (mode === 'selected') {
        return selectedIds?.includes(item.segmentId) ?? false
      }
      
      // For approved_only mode: include user-approved items (even if already complete for re-rendering)
      if (mode === 'approved_only') {
        return item.config.approvalStatus === 'user-approved'
      }
      
      // 'all' mode: skip already complete, include everything else
      if (item.status === 'complete') {
        return false
      }
      
      return true
    })
    
    // Sort by priority
    if (priority === 'approved_first') {
      itemsToProcess.sort((a, b) => {
        const aApproved = a.config.approvalStatus === 'user-approved' ? 0 : 1
        const bApproved = b.config.approvalStatus === 'user-approved' ? 0 : 1
        if (aApproved !== bApproved) return aApproved - bApproved
        return a.sequenceIndex - b.sequenceIndex
      })
    } else {
      // sequence order
      itemsToProcess.sort((a, b) => a.sequenceIndex - b.sequenceIndex)
    }
    
    if (itemsToProcess.length === 0) {
      toast.info('No segments to render')
      return
    }
    
    renderingRef.current = true
    setIsRendering(true)
    setProgress(0)
    setCompletedCount(0)
    setFailedCount(0)
    cancelRequestedRef.current = false
    
    toast.info(`Starting batch render of ${itemsToProcess.length} segments...`)
    
    let completed = 0
    let failed = 0
    const rateLimitRequeues = new Map<string, number>()
    const claimed = new Set<number>()
    const finishedSegmentIds = new Set<string>()
    const claimWaiters: Array<() => void> = []
    const notifyClaim = () => {
      const pending = claimWaiters.splice(0, claimWaiters.length)
      for (const wake of pending) wake()
    }
    const waitForClaim = () =>
      new Promise<void>((resolve) => {
        claimWaiters.push(resolve)
      })

    const runItems = new Map<string, VideoRunItem>(
      itemsToProcess.map((item, idx) => [
        item.segmentId,
        {
          key: item.segmentId,
          label: `Shot ${idx + 1}`,
          status: 'pending' as VideoRunItemStatus,
        },
      ])
    )
    let pausedFor = 0
    let sharedRateLimitUntil = 0
    let nextAllowedDispatchAt = 0
    const rollingDispatchTimestamps: number[] = []
    let effectiveConcurrency = Math.max(1, concurrency)
    let activeWorkers = 0
    let rateLimitHits = 0

    const waitForSharedRateLimitGate = async () => {
      while (!cancelRequestedRef.current && Date.now() < sharedRateLimitUntil) {
        const remainingMs = sharedRateLimitUntil - Date.now()
        await new Promise((r) => setTimeout(r, Math.min(1_000, Math.max(50, remainingMs))))
      }
    }

    const claimNextDispatchWindow = async () => {
      await waitForSharedRateLimitGate()
      if (cancelRequestedRef.current) return

      const now = Date.now()
      const cutoff = now - VIDEO_ROLLING_WINDOW_MS
      while (rollingDispatchTimestamps.length > 0 && rollingDispatchTimestamps[0] <= cutoff) {
        rollingDispatchTimestamps.shift()
      }

      const baseGapMs = Math.max(delayBetween, 1_500)
      let effectiveGapMs = baseGapMs
      if (rollingDispatchTimestamps.length >= VIDEO_BURST_ALLOWANCE) {
        const overBurst = rollingDispatchTimestamps.length - VIDEO_BURST_ALLOWANCE + 1
        effectiveGapMs = Math.min(15_000, Math.round(baseGapMs * (1 + overBurst * 0.5)))
      }

      if (rollingDispatchTimestamps.length >= VIDEO_ROLLING_RPM_CAP) {
        const oldestInCap =
          rollingDispatchTimestamps[rollingDispatchTimestamps.length - VIDEO_ROLLING_RPM_CAP]
        if (oldestInCap !== undefined) {
          nextAllowedDispatchAt = Math.max(
            nextAllowedDispatchAt,
            oldestInCap + VIDEO_ROLLING_WINDOW_MS
          )
        }
      }

      const startAt = Math.max(now, nextAllowedDispatchAt, sharedRateLimitUntil)
      nextAllowedDispatchAt = startAt + effectiveGapMs
      rollingDispatchTimestamps.push(startAt)

      const waitMs = startAt - now
      if (waitMs > 0) {
        let remaining = waitMs
        while (!cancelRequestedRef.current && remaining > 0) {
          const step = Math.min(remaining, 1_000)
          await new Promise((r) => setTimeout(r, step))
          remaining = startAt - Date.now()
        }
      }
      await waitForSharedRateLimitGate()
    }

    const report = (finished: boolean) => {
      const reporter = runReportRef.current
      if (!reporter) return
      reporter.onReport({
        sceneId,
        sceneLabel: reporter.sceneLabel,
        total: itemsToProcess.length,
        completed,
        failed,
        finished,
        cancelled: cancelRequestedRef.current,
        rateLimitCountdown: pausedFor,
        items: [...runItems.values()],
      })
    }

    const markItem = (
      segmentId: string,
      status: VideoRunItemStatus,
      error?: string
    ) => {
      const existing = runItems.get(segmentId)
      if (existing) {
        runItems.set(segmentId, { ...existing, status, ...(error ? { error } : {}) })
      }
      report(false)
    }

    report(false)
    
    // Worker function for concurrent processing with adaptive 429 step-down.
    // Continuation parts wait until the previous part in this batch finishes.
    // Independent shots claim the other worker slot up to `effectiveConcurrency`.
    const worker = async () => {
      while (!cancelRequestedRef.current) {
        await waitForSharedRateLimitGate()
        if (cancelRequestedRef.current) break

        if (activeWorkers >= effectiveConcurrency) {
          const hasUnclaimed = itemsToProcess.some((_, itemIndex) => !claimed.has(itemIndex))
          if (!hasUnclaimed && activeWorkers === 0) break
          await waitForClaim()
          continue
        }

        const liveSegmentsForClaim = getSegments?.() ?? segments
        const index = claimNextRunnableVideoIndex(
          itemsToProcess,
          liveSegmentsForClaim,
          claimed,
          finishedSegmentIds
        )
        if (index >= 0) {
          claimed.add(index)
          activeWorkers += 1
        } else {
          const unclaimed = itemsToProcess.some((_, itemIndex) => !claimed.has(itemIndex))
          const running = itemsToProcess.some(
            (entry, itemIndex) =>
              claimed.has(itemIndex) && !finishedSegmentIds.has(entry.segmentId)
          )
          if (!unclaimed || !running) break
          await waitForClaim()
          continue
        }

        const item = itemsToProcess[index]
        let handedOff = false

        try {
          await claimNextDispatchWindow()
          if (cancelRequestedRef.current) break

          setCurrentSegmentId(item.segmentId)
          setProgress(Math.round(((completed + failed) / itemsToProcess.length) * 100))
          markItem(item.segmentId, 'running')
          
          const config = overrideConfigs?.get(item.segmentId) || item.config
          const effectiveClipLanguage = clipLanguage || config.clipLanguage
          const isLanguageTarget = Boolean(
            effectiveClipLanguage && effectiveClipLanguage.trim().toLowerCase() !== 'en'
          )
          const liveSegments = getSegments?.() ?? segments
          const liveSegment = liveSegments.find((s) => s.segmentId === item.segmentId)
          let batchMethod = config.mode
          const isKlingProvider = config.videoProvider === 'kling'
          if (liveSegment && isVeoChainContinuation(liveSegment) && !isLanguageTarget) {
            const veoRef = resolveVeoRefForExtension(liveSegments, liveSegment)
            if (veoRef) {
              batchMethod = 'EXT'
            } else if (batchMethod === 'EXT' || liveSegment.generationMethod === 'EXT') {
              if (isKlingProvider) {
                batchMethod = 'I2V'
              } else {
                const chainError =
                  'Generate the previous part of this beat first — Veo extension references expire after ~2 days.'
                toast.error(
                  `Generate the previous part of this beat first (segment ${item.segmentId.slice(0, 6)}…). Veo extension references expire after ~2 days.`
                )
                failed++
                setFailedCount(failed)
                markItem(item.segmentId, 'error', chainError)
                continue
              }
            }
          } else if (isLanguageTarget && batchMethod === 'EXT') {
            batchMethod = normalizeReferenceImages(config.referenceImages)?.length ? 'REF' : 'I2V'
          }

          const f2vFrames =
            batchMethod === 'FTV' && liveSegment
              ? resolveF2VFrameUrls(liveSegment, segmentGuideContext?.fullScene)
              : null
          const liveStart = liveSegment
            ? resolveEffectiveStartFrameUrl(
                liveSegment,
                segmentGuideContext?.fullScene,
                sceneImageUrl
              )
            : undefined
          let startUrl = f2vFrames
            ? f2vFrames.startFrameUrl ?? undefined
            : shouldAttachBeatStartFrame(config)
              ? liveStart ??
                (config.startFrameUrl?.trim() ? config.startFrameUrl : undefined)
              : undefined
          if (
            liveSegment &&
            isKlingProvider &&
            batchMethod === 'I2V' &&
            isVeoChainContinuation(liveSegment)
          ) {
            const priorLastFrame = resolvePriorChainLastFrameUrl(liveSegments, liveSegment)
            if (priorLastFrame) startUrl = priorLastFrame
          }
          const endUrl = f2vFrames
            ? f2vFrames.endFrameUrl ?? undefined
            : config.endFrameUrl?.trim()
              ? config.endFrameUrl
              : undefined
          if (batchMethod === 'FTV' && (!startUrl || !endUrl)) {
            if (startUrl && !endUrl) {
              // Graceful downgrade to single-frame I2V when only start frame is available
              batchMethod = 'I2V'
            } else {
              const frameError = 'Generate start and end frames for frame-to-video first.'
              toast.error(frameError)
              failed++
              setFailedCount(failed)
              markItem(item.segmentId, 'error', frameError)
              continue
            }
          }

          const genType: 'T2V' | 'I2V' =
            batchMethod === 'I2V' || batchMethod === 'FTV' || batchMethod === 'EXT'
              ? 'I2V'
              : 'T2V'

          const previousSegmentVeoRef =
            liveSegment && batchMethod === 'EXT'
              ? resolveVeoRefForExtension(liveSegments, liveSegment)
              : undefined
          const previousSegmentLastFrameUrl =
            liveSegment && batchMethod === 'I2V' && isVeoChainContinuation(liveSegment)
              ? resolvePriorChainLastFrameUrl(liveSegments, liveSegment)
              : undefined

          const referenceImages = normalizeReferenceImages(config.referenceImages)
          
          await onGenerate(
            sceneId,
            item.segmentId,
            genType,
            {
              startFrameUrl: startUrl,
              endFrameUrl: endUrl,
              sourceVideoUrl: previousSegmentVeoRef || config.sourceVideoUrl || undefined,
              prompt: config.prompt,
              negativePrompt: config.negativePrompt || undefined,
              duration:
                batchMethod === 'EXT'
                  ? config.videoProvider === 'vertex'
                    ? 10
                    : DEFAULT_VEO_CLIP_DURATION
                  : config.duration,
              aspectRatio: config.aspectRatio,
              resolution:
                batchMethod === 'EXT' && config.videoProvider !== 'vertex'
                  ? '720p'
                  : config.resolution,
              frameRate: config.frameRate,
              thinkingLevel: config.thinkingLevel,
              omniMultiShot: config.omniMultiShot,
              preferOmni: config.preferOmni,
              generationMethod: batchMethod,
              guidePrompt: config.guidePrompt,
              previousSegmentVeoRef,
              previousSegmentLastFrameUrl,
              referenceImages,
              qualityTier: config.qualityTier,
              apiPromptOverride: config.useCustomApiPrompt ? config.apiPromptOverride : undefined,
              allowPolicyFallback: config.allowPolicyFallback === true,
              videoProvider: config.videoProvider,
              videoModel: config.videoModel,
              klingModel: config.klingModel,
              klingQuality: config.klingQuality,
              cfgScale: config.cfgScale,
              sound: config.sound,
              watermarkEnabled: config.watermarkEnabled,
              elementList: config.elementIds,
              voiceList: config.voiceList,
              multiShot: config.multiShot,
              shotType: config.shotType,
              multiPrompt: config.multiPrompt,
              preset: config.preset,
              allowVeoFallback: config.allowVeoFallback,
              expressMode: config.expressMode,
              useBeatFrameAsStart: config.useBeatFrameAsStart === true,
              ...(effectiveClipLanguage ? { clipLanguage: effectiveClipLanguage } : {}),
              ...(config.includeCaptions !== undefined
                ? { includeCaptions: config.includeCaptions === true }
                : {}),
              ...(config.i2vPromptMode ? { i2vPromptMode: config.i2vPromptMode } : {}),
            }
          )
          
          completed++
          setCompletedCount(completed)
          markItem(item.segmentId, 'done')
          nextAllowedDispatchAt = Math.max(nextAllowedDispatchAt, Date.now() + delayBetween)
        } catch (error: any) {
          console.error(`[VideoQueue] Failed to render segment ${item.segmentId}:`, error)
          
          // Check if this is a rate limit error
          const errorMessage = error?.message || error?.toString() || ''
          const isRateLimit =
            isRateLimitError(error) ||
            errorMessage.includes('isRateLimited')
          
          if (isRateLimit) {
            rateLimitHits += 1
            const prevConcurrency = effectiveConcurrency
            effectiveConcurrency = computeSteppedDownConcurrency({
              currentConcurrency: effectiveConcurrency,
              rateLimitHits,
              minConcurrency: 1,
              sequentialThreshold: 2,
            })

            // Honor server-supplied Retry-After when available; otherwise use a shorter
            // initial cooldown while stepping down concurrency so retries do not stall
            // longer than a sequential run.
            const retryMatch = errorMessage.match(/(\d+)\s*seconds?/i)
            const parsedSeconds = retryMatch ? parseInt(retryMatch[1], 10) : NaN
            const waitSeconds = Number.isFinite(parsedSeconds)
              ? Math.min(90, Math.max(15, parsedSeconds))
              : rateLimitHits >= 2
                ? 45
                : 30
            const delayMs = fullJitterDelayMs({
              attempt: 0,
              baseMs: 3_000,
              capMs: 10_000,
              retryAfterMs: waitSeconds * 1000,
            })
            const jitteredSeconds = Math.max(waitSeconds, Math.ceil(delayMs / 1000))
            const cooldownUntil = Date.now() + jitteredSeconds * 1000
            sharedRateLimitUntil = Math.max(sharedRateLimitUntil, cooldownUntil)
            nextAllowedDispatchAt = Math.max(nextAllowedDispatchAt, sharedRateLimitUntil)

            const stepDownNote =
              effectiveConcurrency < prevConcurrency
                ? effectiveConcurrency === 1
                  ? ' Stepping down to sequential (1 at a time).'
                  : ` Stepping down to ${effectiveConcurrency} concurrent.`
                : ''
            console.log(
              `[VideoQueue] Rate limited! Concurrency ${prevConcurrency} -> ${effectiveConcurrency}; pausing workers for ${jitteredSeconds}s...`
            )
            toast.warning(`Rate limit hit.${stepDownNote} Pausing for ${jitteredSeconds}s...`, {
              duration: 5000,
            })
            
            // Set paused state with countdown
            setIsRateLimitPaused(true)
            setRateLimitCountdown(jitteredSeconds)
            markItem(
              item.segmentId,
              'pending',
              `Rate limited — retrying in ${jitteredSeconds}s${effectiveConcurrency === 1 ? ' (sequential)' : ''}`
            )
            
            // Countdown timer synchronized with sharedRateLimitUntil
            while (!cancelRequestedRef.current) {
              const secLeft = Math.ceil((sharedRateLimitUntil - Date.now()) / 1000)
              if (secLeft <= 0) break
              setRateLimitCountdown(secLeft)
              pausedFor = secLeft
              report(false)
              await new Promise(r => setTimeout(r, 1000))
            }
            
            setIsRateLimitPaused(false)
            setRateLimitCountdown(0)
            pausedFor = 0
            
            if (!cancelRequestedRef.current) {
              const requeues = rateLimitRequeues.get(item.segmentId) ?? 0
              if (requeues < MAX_RATE_LIMIT_REQUEUES_PER_BEAT) {
                rateLimitRequeues.set(item.segmentId, requeues + 1)
                toast.info(
                  effectiveConcurrency === 1
                    ? 'Rate limit cleared. Resuming sequentially (1 at a time)...'
                    : `Rate limit cleared. Resuming (${effectiveConcurrency} concurrent)...`
                )
                itemsToProcess.push(item)
                handedOff = true
                notifyClaim()
                continue
              }
              failed++
              setFailedCount(failed)
              markItem(item.segmentId, 'error', 'Rate limit persisted after retries')
            }
          } else {
            failed++
            setFailedCount(failed)
            markItem(
              item.segmentId,
              'error',
              String(error?.message || error || 'Render failed')
            )
          }
        } finally {
          activeWorkers = Math.max(0, activeWorkers - 1)
          if (!handedOff) {
            finishedSegmentIds.add(item.segmentId)
          }
          notifyClaim()
        }

        // Maintain inter-clip spacing across both serial and parallel runs
        if (itemsToProcess.some((_, itemIndex) => !claimed.has(itemIndex))) {
          await new Promise((resolve) => setTimeout(resolve, delayBetween))
        }
      }
    }
    
    try {
      // Start workers
      const workers = Array.from({ length: Math.min(concurrency, itemsToProcess.length) }, () => worker())
      await Promise.all(workers)

      setProgress(100)
      setCurrentSegmentId(null)
      report(true)

      if (cancelRequestedRef.current) {
        toast.info(`Video Agent cancelled after ${completed} segment${completed === 1 ? '' : 's'}`)
      } else if (failed === 0) {
        toast.success(`Successfully rendered ${completed} segments!`)
      } else {
        toast.warning(`Rendered ${completed} segments, ${failed} failed`)
      }
    } finally {
      renderingRef.current = false
      setCurrentSegmentId(null)
      setIsRendering(false)
    }
  }, [queue, sceneId, onGenerate, segments, getSegments, segmentGuideContext, sceneImageUrl])
  
  // Cancel rendering
  const cancelRendering = useCallback(() => {
    cancelRequestedRef.current = true
  }, [])
  
  // Reset queue to auto-drafted state
  const resetQueue = useCallback(() => {
    setUserConfigs(new Map())
    setProgress(0)
    setCompletedCount(0)
    setFailedCount(0)
  }, [])
  
  return {
    // State
    queue,
    isRendering,
    progress,
    currentSegmentId,
    completedCount,
    failedCount,
    isRateLimitPaused,
    rateLimitCountdown,
    isUpdatingPrompts,
    // Actions
    updateConfig,
    approveSegment,
    processQueue,
    cancelRendering,
    resetQueue,
    getQueueItem,
  }
}

export default useVideoQueue

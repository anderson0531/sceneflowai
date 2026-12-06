'use client'

import { useState, useCallback, useEffect } from 'react'
import type {
  AddEpisodesRequest,
  SeriesResponse,
  CreateSeriesRequest,
  UpdateSeriesRequest,
  GenerateSeriesRequest,
  BibleSyncRequest,
  BibleSyncDiff,
  StartEpisodeResponse,
  ReferenceTransferRequest,
  ReferenceTransferDirection,
} from '@/types/series'
import type { ReferenceTransferCatalog } from '@/lib/series/referenceTransfer'
import type { ReferenceTransferDiff } from '@/lib/series/referenceTransfer'
import {
  getActiveWorkspaceOwnerId,
  subscribeActiveWorkspace,
} from '@/lib/producer/activeWorkspaceClient'

const API_BASE = '/api/series'

/**
 * Hook for series list operations
 */
export function useSeriesList(userId: string | null) {
  const [series, setSeries] = useState<SeriesResponse[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [activeWorkspaceOwnerId, setActiveWorkspaceOwnerId] = useState<string>('all')

  useEffect(() => {
    setActiveWorkspaceOwnerId(getActiveWorkspaceOwnerId())
    return subscribeActiveWorkspace((nextScope) => {
      setActiveWorkspaceOwnerId(nextScope)
      setPage(1)
    })
  }, [])

  const fetchSeries = useCallback(async (pageNum: number = 1, status?: string) => {
    if (!userId) return
    
    setIsLoading(true)
    setError(null)
    
    try {
      const params = new URLSearchParams({
        userId,
        page: String(pageNum),
        pageSize: '24'
      })
      if (status) params.set('status', status)
      if (activeWorkspaceOwnerId && activeWorkspaceOwnerId !== 'all') {
        params.set('workspaceOwnerId', activeWorkspaceOwnerId)
      }
      
      const response = await fetch(`${API_BASE}?${params}`)
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch series')
      }
      
      setSeries(data.series)
      setPage(data.page)
      setTotal(data.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setIsLoading(false)
    }
  }, [userId, activeWorkspaceOwnerId])

  useEffect(() => {
    fetchSeries()
  }, [fetchSeries])

  const createSeries = useCallback(async (request: CreateSeriesRequest) => {
    setIsLoading(true)
    setError(null)
    
    try {
      const response = await fetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to create series')
      }
      
      setSeries(prev => [data.series, ...prev])
      return data.series as SeriesResponse
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [])

  const deleteSeries = useCallback(async (seriesId: string) => {
    setIsLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}`, {
        method: 'DELETE'
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to delete series')
      }
      
      setSeries(prev => prev.filter(s => s.id !== seriesId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [])

  const updateSeriesStatus = useCallback(async (seriesId: string, status: SeriesResponse['status']) => {
    try {
      const response = await fetch(`${API_BASE}/${seriesId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      })
      const data = await response.json()
      if (!data.success) {
        throw new Error(data.error || 'Failed to update series status')
      }
      setSeries(prev => prev.map(s => (s.id === seriesId ? data.series : s)))
      return data.series as SeriesResponse
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    }
  }, [])

  return {
    series,
    isLoading,
    error,
    page,
    total,
    fetchSeries,
    createSeries,
    deleteSeries,
    updateSeriesStatus,
    setPage: (p: number) => fetchSeries(p)
  }
}

/**
 * Hook for single series operations
 */
export function useSeries(seriesId: string | null) {
  const [series, setSeries] = useState<SeriesResponse | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchSeries = useCallback(async () => {
    if (!seriesId) return
    
    setIsLoading(true)
    setError(null)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}?includeEpisodes=true`)
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to fetch series')
      }
      
      setSeries(data.series)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setIsLoading(false)
    }
  }, [seriesId])

  useEffect(() => {
    fetchSeries()
  }, [fetchSeries])

  const updateSeries = useCallback(async (updates: UpdateSeriesRequest) => {
    if (!seriesId) throw new Error('No series selected')
    
    setIsLoading(true)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to update series')
      }
      
      setSeries(data.series)
      return data.series as SeriesResponse
    } catch (err) {
      throw err
    } finally {
      setIsLoading(false)
    }
  }, [seriesId])

  const generateStoryline = useCallback(async (request: GenerateSeriesRequest) => {
    if (!seriesId) throw new Error('No series selected')
    
    setIsGenerating(true)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      })
      const raw = await response.text()
      let data: {
        success?: boolean
        error?: string
        series?: SeriesResponse
        generated?: Record<string, unknown>
      } = {}
      try {
        data = raw ? JSON.parse(raw) : {}
      } catch {
        throw new Error(
          response.status >= 500
            ? 'Generation failed (server timeout or out of memory). Try fewer episodes or use “Add episodes” to expand in smaller batches.'
            : 'Invalid response from server'
        )
      }
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to generate storyline')
      }
      
      setSeries(data.series as SeriesResponse)
      return {
        series: data.series as SeriesResponse,
        generated: data.generated
      }
    } catch (err) {
      throw err
    } finally {
      setIsGenerating(false)
    }
  }, [seriesId])

  const addMoreEpisodes = useCallback(async (countOrOptions: number | AddEpisodesRequest = 5) => {
    if (!seriesId) throw new Error('No series selected')

    const payload: AddEpisodesRequest =
      typeof countOrOptions === 'number'
        ? { count: countOrOptions }
        : { count: 5, ...countOrOptions }

    setIsGenerating(true)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}/episodes/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to add episodes')
      }
      
      // Refresh the series to get updated episodes & seasons
      await fetchSeries()
      
      return {
        added: data.added,
        totalEpisodes: data.totalEpisodes,
        newEpisodes: data.newEpisodes,
        season: data.season,
        seasons: data.seasons,
        canAddMore: data.canAddMore
      }
    } catch (err) {
      throw err
    } finally {
      setIsGenerating(false)
    }
  }, [seriesId, fetchSeries])

  return {
    series,
    isLoading,
    isGenerating,
    error,
    fetchSeries,
    updateSeries,
    generateStoryline,
    addMoreEpisodes,
    setSeries
  }
}

/**
 * Hook for episode operations
 */
export function useEpisode(seriesId: string | null) {
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const startEpisode = useCallback(async (
    episodeId: string,
    userId: string
  ): Promise<StartEpisodeResponse> => {
    if (!seriesId) throw new Error('No series selected')
    
    setIsStarting(true)
    setError(null)
    
    try {
      const response = await fetch(
        `${API_BASE}/${seriesId}/episodes/${episodeId}/start`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId })
        }
      )
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to start episode')
      }
      
      return data as StartEpisodeResponse
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    } finally {
      setIsStarting(false)
    }
  }, [seriesId])

  return {
    isStarting,
    error,
    startEpisode
  }
}

/**
 * Hook for reference library sync operations
 */
export function useProductionBible(seriesId: string | null) {
  const [isSyncing, setIsSyncing] = useState(false)
  const [pendingDiff, setPendingDiff] = useState<BibleSyncDiff | null>(null)
  const [error, setError] = useState<string | null>(null)

  const previewSync = useCallback(async (request: BibleSyncRequest) => {
    if (!seriesId) throw new Error('No series selected')
    
    setIsSyncing(true)
    setError(null)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}/bible`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...request, preview: true })
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to preview sync')
      }
      
      setPendingDiff(data.diff)
      return data.diff as BibleSyncDiff
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    } finally {
      setIsSyncing(false)
    }
  }, [seriesId])

  const pushToBible = useCallback(async (request: BibleSyncRequest) => {
    if (!seriesId) throw new Error('No series selected')
    
    setIsSyncing(true)
    setError(null)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}/bible`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...request, preview: false })
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to sync to bible')
      }
      
      setPendingDiff(null)
      return {
        changes: data.changes as BibleSyncDiff,
        newVersion: data.newVersion
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    } finally {
      setIsSyncing(false)
    }
  }, [seriesId])

  const pullFromBible = useCallback(async (projectId: string, syncFields?: string[]) => {
    if (!seriesId) throw new Error('No series selected')
    
    setIsSyncing(true)
    setError(null)
    
    try {
      const response = await fetch(`${API_BASE}/${seriesId}/bible`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, syncFields })
      })
      const data = await response.json()
      
      if (!data.success) {
        throw new Error(data.error || 'Failed to pull from bible')
      }
      
      return {
        syncedFields: data.syncedFields,
        bibleVersion: data.bibleVersion
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
      throw err
    } finally {
      setIsSyncing(false)
    }
  }, [seriesId])

  return {
    isSyncing,
    pendingDiff,
    error,
    previewSync,
    pushToBible,
    pullFromBible,
    clearPendingDiff: () => setPendingDiff(null)
  }
}

/**
 * Asset-level reference library transfer (series ↔ project)
 */
export function useReferenceTransfer(seriesId: string | null) {
  const [isTransferring, setIsTransferring] = useState(false)
  const [catalog, setCatalog] = useState<ReferenceTransferCatalog | null>(null)
  const [pendingDiff, setPendingDiff] = useState<ReferenceTransferDiff | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadCatalog = useCallback(
    async (projectId: string, options?: { importMode?: boolean }) => {
      if (!seriesId) throw new Error('No series selected')
      setError(null)
      const params = new URLSearchParams({ projectId })
      if (options?.importMode) params.set('mode', 'import')
      const response = await fetch(
        `${API_BASE}/${seriesId}/bible/transfer?${params.toString()}`
      )
      const data = await response.json()
      if (!data.success) throw new Error(data.error || 'Failed to load catalog')
      setCatalog(data.catalog)
      return data.catalog as ReferenceTransferCatalog
    },
    [seriesId]
  )

  const previewTransfer = useCallback(
    async (request: ReferenceTransferRequest) => {
      if (!seriesId) throw new Error('No series selected')
      setIsTransferring(true)
      setError(null)
      try {
        const response = await fetch(`${API_BASE}/${seriesId}/bible/transfer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...request, preview: true }),
        })
        const data = await response.json()
        if (!data.success) throw new Error(data.error || 'Preview failed')
        setPendingDiff(data.diff)
        return data.diff as ReferenceTransferDiff
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error')
        throw err
      } finally {
        setIsTransferring(false)
      }
    },
    [seriesId]
  )

  const applyTransfer = useCallback(
    async (request: ReferenceTransferRequest) => {
      if (!seriesId) throw new Error('No series selected')
      setIsTransferring(true)
      setError(null)
      try {
        const response = await fetch(`${API_BASE}/${seriesId}/bible/transfer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...request, preview: false }),
        })
        const data = await response.json()
        if (!data.success) throw new Error(data.error || 'Transfer failed')
        setPendingDiff(null)
        return data
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error')
        throw err
      } finally {
        setIsTransferring(false)
      }
    },
    [seriesId]
  )

  const clearPendingDiff = useCallback(() => setPendingDiff(null), [])

  return {
    isTransferring,
    catalog,
    pendingDiff,
    error,
    loadCatalog,
    previewTransfer,
    applyTransfer,
    clearPendingDiff,
  }
}

export type { ReferenceTransferDirection }

/**
 * Combined hook for full series studio functionality
 */
export function useSeriesStudio(seriesId: string | null, userId: string | null) {
  const seriesHook = useSeries(seriesId)
  const episodeHook = useEpisode(seriesId)
  const bibleHook = useProductionBible(seriesId)
  
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null)
  const [editMode, setEditMode] = useState<'view' | 'edit' | 'generate'>('view')

  useEffect(() => {
    const blueprints = seriesHook.series?.episodeBlueprints
    if (!blueprints || blueprints.length === 0) return
    const exists = selectedEpisodeId && blueprints.some((ep) => ep.id === selectedEpisodeId)
    if (!exists) {
      const ordered = [...blueprints].sort((a, b) => a.episodeNumber - b.episodeNumber)
      const inProgressEp = ordered.find((ep) => ep.status === 'in_progress')
      setSelectedEpisodeId((inProgressEp || ordered[0]).id)
    }
  }, [seriesHook.series?.episodeBlueprints, selectedEpisodeId])

  const selectedEpisode = seriesHook.series?.episodeBlueprints?.find(
    ep => ep.id === selectedEpisodeId
  )

  const handleStartEpisode = useCallback(async (episodeId: string) => {
    if (!userId) throw new Error('User not authenticated')
    const result = await episodeHook.startEpisode(episodeId, userId)
    // Refresh series to get updated episode status
    await seriesHook.fetchSeries()
    return result
  }, [userId, episodeHook, seriesHook])

  return {
    // Series state
    series: seriesHook.series,
    isLoading: seriesHook.isLoading,
    isGenerating: seriesHook.isGenerating,
    error: seriesHook.error || episodeHook.error || bibleHook.error,
    
    // Series actions
    updateSeries: seriesHook.updateSeries,
    generateStoryline: seriesHook.generateStoryline,
    addMoreEpisodes: seriesHook.addMoreEpisodes,
    refreshSeries: seriesHook.fetchSeries,
    setSeries: seriesHook.setSeries,
    
    // Episode state
    selectedEpisodeId,
    selectedEpisode,
    isStartingEpisode: episodeHook.isStarting,
    
    // Episode actions
    setSelectedEpisodeId,
    startEpisode: handleStartEpisode,
    
    // Bible state
    isSyncingBible: bibleHook.isSyncing,
    pendingBibleDiff: bibleHook.pendingDiff,
    
    // Bible actions
    previewBibleSync: bibleHook.previewSync,
    pushToBible: bibleHook.pushToBible,
    pullFromBible: bibleHook.pullFromBible,
    clearPendingDiff: bibleHook.clearPendingDiff,
    
    // UI state
    editMode,
    setEditMode
  }
}

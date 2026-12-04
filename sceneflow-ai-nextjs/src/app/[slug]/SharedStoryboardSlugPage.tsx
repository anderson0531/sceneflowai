'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, RefreshCw } from 'lucide-react'
import { StandaloneStoryboardPlayer } from '@/components/vision/StandaloneStoryboardPlayer'
import { ScreeningRoomLoadingState } from '@/components/screening-room/ScreeningRoomLoadingState'

export default function SharedStoryboardSlugPage({ slug }: { slug: string }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [projectData, setProjectData] = useState<any>(null)
  const [shareToken, setShareToken] = useState<string | null>(null)

  const loadSharedProject = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/vision/shared-project/${encodeURIComponent(slug)}`, {
        cache: 'no-store',
      })
      const data = await response.json().catch(() => ({}))

      if (!response.ok || !data?.project) {
        throw new Error(data?.error || 'Failed to load shared Screening Room')
      }

      setProjectData(data.project)
      setShareToken(data.project.shareToken || slug)
    } catch (err: any) {
      setError(err?.message || 'Unable to load this Screening Room link right now.')
    } finally {
      setLoading(false)
    }
  }, [slug])

  useEffect(() => {
    void loadSharedProject()
  }, [loadSharedProject])

  if (loading) {
    return <ScreeningRoomLoadingState />
  }

  if (error || !projectData) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-950/90 p-6 text-center text-white space-y-4">
          <AlertCircle className="w-12 h-12 mx-auto text-amber-400" />
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">Screening Room Unavailable</h1>
            <p className="text-sm text-gray-400">
              {error || 'This Screening Room link could not be loaded.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void loadSharedProject()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
            <Link
              href="/"
              className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-4 py-2 text-sm font-medium text-gray-200 transition-colors"
            >
              Back to SceneFlow
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black">
      <StandaloneStoryboardPlayer
        projectData={projectData}
        shareToken={shareToken || slug}
        allowFeedback={projectData.allowFeedback !== false}
      />
    </div>
  )
}

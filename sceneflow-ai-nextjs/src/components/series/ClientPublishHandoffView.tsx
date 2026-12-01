'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Loader2,
  ShieldCheck,
  Sparkles,
  Unlink,
  Youtube,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ClientDeliveryPayload } from '@/lib/series/seriesPublishHandoff'
import type { YouTubePrivacyStatus } from '@/types/seriesPublishing'

export function ClientPublishHandoffView({ handoffToken }: { handoffToken: string }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [delivery, setDelivery] = useState<ClientDeliveryPayload | null>(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [privacyStatus, setPrivacyStatus] = useState<YouTubePrivacyStatus>('unlisted')
  const [selectedPlaylists, setSelectedPlaylists] = useState<string[]>(['all_chapters'])
  const [allowPmPublish, setAllowPmPublish] = useState(false)
  const [notifySubscribers, setNotifySubscribers] = useState(true)
  const [personalNote, setPersonalNote] = useState('')

  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [copiedField, setCopiedField] = useState<string | null>(null)

  const loadDelivery = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/deliver/${encodeURIComponent(handoffToken)}`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success?: boolean
        delivery?: ClientDeliveryPayload
        error?: string
      }
      if (!res.ok || !json.success || !json.delivery) {
        setError(json.error || 'Delivery link not found or expired.')
        return
      }
      const d = json.delivery
      setDelivery(d)
      setTitle(d.episode.packagedTitle)
      setDescription(d.episode.packagedDescription)
      setPrivacyStatus(d.defaultPrivacy)
      setSelectedPlaylists(
        d.episode.assignedPlaylistKeys.length > 0 ? d.episode.assignedPlaylistKeys : ['all_chapters']
      )
      setAllowPmPublish(Boolean(d.connectedChannel.allowPmPublish))
    } catch {
      setError('Unable to load delivery package.')
    } finally {
      setLoading(false)
    }
  }, [handoffToken])

  useEffect(() => {
    void loadDelivery()
  }, [loadDelivery])

  const copyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(field)
      setTimeout(() => setCopiedField(null), 2000)
    } catch {
      /* ignore clipboard errors */
    }
  }

  const togglePlaylist = (key: string) => {
    if (key === 'all_chapters') return // master playlist always included
    setSelectedPlaylists((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const handleApproveOnly = async () => {
    setBusyAction('approve')
    setFeedback(null)
    try {
      const res = await fetch(`/api/deliver/${encodeURIComponent(handoffToken)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve' }),
      })
      const json = (await res.json()) as { success?: boolean; error?: string }
      if (!res.ok || !json.success) {
        setFeedback({ kind: 'error', text: json.error || 'Approval failed' })
      } else {
        setFeedback({
          kind: 'success',
          text: 'Episode approved! Your producer or Series Steward has been notified.',
        })
        await loadDelivery()
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleConnectYouTube = async () => {
    setBusyAction('connect')
    setFeedback(null)
    try {
      const res = await fetch(`/api/deliver/${encodeURIComponent(handoffToken)}/youtube/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ popup: false }),
      })
      const json = (await res.json()) as { success?: boolean; authUrl?: string; error?: string }
      if (!res.ok || !json.success || !json.authUrl) {
        setFeedback({ kind: 'error', text: json.error || 'Unable to start YouTube authorization' })
        return
      }
      window.location.href = json.authUrl
    } finally {
      setBusyAction(null)
    }
  }

  const handleDisconnectYouTube = async () => {
    setBusyAction('disconnect')
    setFeedback(null)
    try {
      const res = await fetch(`/api/deliver/${encodeURIComponent(handoffToken)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect_youtube' }),
      })
      const json = (await res.json()) as { success?: boolean; error?: string }
      if (!res.ok || !json.success) {
        setFeedback({ kind: 'error', text: json.error || 'Disconnect failed' })
      } else {
        setFeedback({ kind: 'success', text: 'YouTube channel disconnected from this series.' })
        await loadDelivery()
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handlePublishToYouTube = async () => {
    setBusyAction('publish')
    setFeedback(null)
    try {
      const res = await fetch(`/api/deliver/${encodeURIComponent(handoffToken)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          privacyStatus,
          playlistKeys: selectedPlaylists,
          allowPmPublish,
          notifySubscribers,
          personalNote: personalNote.trim() || undefined,
        }),
      })
      const json = (await res.json()) as {
        success?: boolean
        videoUrl?: string
        notificationResult?: { sentCount: number }
        error?: string
      }
      if (!res.ok || !json.success) {
        setFeedback({ kind: 'error', text: json.error || 'YouTube publish failed' })
      } else {
        const notifyNote = json.notificationResult
          ? ` Sent premiere alerts to ${json.notificationResult.sentCount} subscriber(s).`
          : ''
        setFeedback({
          kind: 'success',
          text: `Published to your YouTube channel!${notifyNote}`,
        })
        await loadDelivery()
      }
    } finally {
      setBusyAction(null)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
      </div>
    )
  }

  if (error || !delivery) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900/80 p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-amber-400" />
          <h1 className="text-xl font-semibold">Delivery Link Unavailable</h1>
          <p className="mt-2 text-sm text-slate-400">{error || 'This link has expired.'}</p>
        </div>
      </div>
    )
  }

  const accent = delivery.branding?.accentColor || '#0891b2'
  const canConnect = delivery.allowedActions.includes('connect_youtube')
  const canPublish = delivery.allowedActions.includes('publish_youtube')
  const isDirectVideo =
    Boolean(delivery.episode.videoUrl) && /\.(mp4|webm|mov)(\?|$)/i.test(delivery.episode.videoUrl || '')

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-white/10 bg-slate-900/80">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <div className="flex items-center gap-3.5">
            {delivery.branding?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={delivery.branding.logoUrl}
                alt={delivery.branding.studioName || delivery.seriesTitle}
                className="h-11 w-11 rounded-xl border border-white/15 object-cover"
              />
            ) : (
              <div
                className="flex h-11 w-11 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: accent }}
              >
                <Film className="h-5 w-5" />
              </div>
            )}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
                {delivery.branding?.studioName || 'Series Episode Delivery'}
              </p>
              <h1 className="text-xl font-bold sm:text-2xl">
                {delivery.seriesTitle} · Episode {delivery.episode.episodeNumber}
              </h1>
            </div>
          </div>

          <span
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-wider',
              delivery.handoffStatus === 'published'
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                : delivery.handoffStatus === 'approved'
                  ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                  : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
            )}
          >
            {delivery.handoffStatus}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {feedback ? (
          <div
            className={cn(
              'rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5',
              feedback.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-red-500/40 bg-red-500/10 text-red-200'
            )}
          >
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            )}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        {/* Step 1: Preview & Approve */}
        <section className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70">
          <div className="border-b border-white/10 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400">Step 1 · Review Film</p>
              <h2 className="text-lg font-semibold text-white">{delivery.episode.title}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {delivery.episode.videoUrl ? (
                <a
                  href={delivery.episode.videoUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download 4K MP4
                </a>
              ) : null}
              {delivery.episode.thumbnailUrl ? (
                <a
                  href={delivery.episode.thumbnailUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Thumbnail
                </a>
              ) : null}
              {delivery.handoffStatus === 'active' ? (
                <button
                  type="button"
                  onClick={() => void handleApproveOnly()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {busyAction === 'approve' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Approve Final Cut
                </button>
              ) : null}
            </div>
          </div>

          <div className="aspect-video w-full bg-black">
            {isDirectVideo && delivery.episode.videoUrl ? (
              <video
                src={delivery.episode.videoUrl}
                poster={delivery.episode.thumbnailUrl}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
            ) : delivery.episode.youtube?.videoId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(delivery.episode.youtube.videoId)}?rel=0`}
                title={delivery.episode.title}
                allowFullScreen
                className="h-full w-full border-0"
              />
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-sm text-slate-400">
                Master preview stream will appear here once rendered.
              </div>
            )}
          </div>
        </section>

        {/* Step 2: Publish to Family YouTube Channel */}
        <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400">
                Step 2 · Publish to Your YouTube Channel
              </p>
              <h2 className="mt-1 text-lg font-semibold text-white">
                {delivery.mode === 'family_legacy'
                  ? 'Keep 100% ownership on your Family YouTube Channel'
                  : 'Publish Directly to YouTube Playlists'}
              </h2>
            </div>

            {delivery.episode.youtube?.videoUrl ? (
              <a
                href={delivery.episode.youtube.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600/90 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                <Youtube className="h-4 w-4" />
                View Published Video
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
          </div>

          {delivery.mode === 'family_legacy' && !delivery.connectedChannel.connected ? (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
              <strong className="font-semibold text-amber-200">
                Tip — Create a Free YouTube Brand Account (30 seconds):
              </strong>{' '}
              Before connecting, create a dedicated channel named after your family (e.g.,{' '}
              <em>&ldquo;{delivery.seriesTitle}&rdquo;</em>) at{' '}
              <a
                href="https://www.youtube.com/channel_switcher"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-amber-200"
              >
                youtube.com/channel_switcher
              </a>
              . That keeps family memoirs separate from your personal account and lets you add
              siblings or children as co-managers for future generations.
            </div>
          ) : null}

          {delivery.connectedChannel.connected ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
              <div className="flex items-center gap-2.5 text-sm">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span>
                  Connected YouTube Channel:{' '}
                  <strong className="text-white">{delivery.connectedChannel.channelTitle}</strong>
                </span>
              </div>
              {delivery.recipientRole === 'steward' ? (
                <button
                  type="button"
                  onClick={() => void handleDisconnectYouTube()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              ) : null}
            </div>
          ) : canConnect ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3.5">
              <div className="text-xs text-slate-300">
                {delivery.clientOAuthEnabled
                  ? 'Authorize your YouTube channel once — no SceneFlow account required. We stream the 4K file directly from our cloud to your YouTube channel.'
                  : 'One-click Google OAuth handoff is enabled once verified. Meanwhile, download the 4K MP4 above and use the 1-Click Copy Pack below — or add your studio as a Manager on your YouTube Brand Account.'}
              </div>
              {delivery.clientOAuthEnabled ? (
                <button
                  type="button"
                  onClick={() => void handleConnectYouTube()}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
                >
                  {busyAction === 'connect' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Youtube className="h-4 w-4" />
                  )}
                  Connect YouTube Channel
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Packaged Metadata & Multi-Playlist Picker */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">Video Title</label>
                  <button
                    type="button"
                    onClick={() => void copyText('title', title)}
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                  >
                    {copiedField === 'title' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy Title
                  </button>
                </div>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    Description (Chapters, Playlists &amp; Series Join Code)
                  </label>
                  <button
                    type="button"
                    onClick={() => void copyText('description', description)}
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                  >
                    {copiedField === 'description' ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    Copy Description
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs leading-relaxed text-slate-200"
                />
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-300">
                  Assign to YouTube Playlists
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {delivery.playlists.map((pl) => {
                    const active = selectedPlaylists.includes(pl.key) || pl.key === 'all_chapters'
                    return (
                      <button
                        key={pl.key}
                        type="button"
                        onClick={() => togglePlaylist(pl.key)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium',
                          active
                            ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                            : 'border-white/10 bg-slate-950/60 text-slate-400 hover:text-white'
                        )}
                      >
                        {pl.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300">YouTube Privacy</label>
                <select
                  value={privacyStatus}
                  onChange={(e) => setPrivacyStatus(e.target.value as YouTubePrivacyStatus)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white"
                >
                  <option value="unlisted">Unlisted (Recommended for Family — link only)</option>
                  <option value="private">Private (Invited Google accounts only)</option>
                  <option value="public">Public (Visible in YouTube search)</option>
                </select>
              </div>

              {delivery.recipientRole === 'steward' && delivery.connectedChannel.connected ? (
                <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-slate-950/50 p-3 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={allowPmPublish}
                    onChange={(e) => setAllowPmPublish(e.target.checked)}
                    className="mt-0.5 rounded border-white/20"
                  />
                  <span>
                    Allow {delivery.branding?.studioName || 'the studio'} to publish future approved
                    family chapters directly to this connected YouTube channel (revocable anytime).
                  </span>
                </label>
              ) : null}

              <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-slate-950/50 p-3 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={notifySubscribers}
                  onChange={(e) => setNotifySubscribers(e.target.checked)}
                  className="mt-0.5 rounded border-white/20"
                />
                <span>Email subscribed family members &amp; friends in their preferred language when published.</span>
              </label>

              {notifySubscribers ? (
                <input
                  value={personalNote}
                  onChange={(e) => setPersonalNote(e.target.value)}
                  placeholder="Optional personal note for family alert email..."
                  className="w-full rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
              ) : null}

              {canPublish && delivery.connectedChannel.connected ? (
                <button
                  type="button"
                  onClick={() => void handlePublishToYouTube()}
                  disabled={busyAction !== null}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  {busyAction === 'publish' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Approve &amp; Publish to YouTube
                </button>
              ) : null}

              <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-300">
                    WhatsApp / Private Facebook Group Post
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText('share', delivery.episode.shareAnnouncement)}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:text-emerald-200"
                  >
                    {copiedField === 'share' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy Post
                  </button>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-xs text-slate-400">
                  {delivery.episode.shareAnnouncement}
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

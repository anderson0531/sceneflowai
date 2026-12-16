'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  Bell,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Youtube,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import type { EpisodeBlueprintResponse } from '@/types/series'
import type {
  SeriesPlaylistTaxonomy,
  SeriesPublishingConfig,
  SeriesPublishingMode,
} from '@/types/seriesPublishing'

interface SubscriberSummary {
  counts: { total: number; confirmed: number; pending: number; unsubscribed: number }
  confirmedByLanguage: Record<string, number>
  subscribers: Array<{
    id: string
    email: string
    displayName?: string | null
    preferredLanguage: string
    status: string
  }>
}

interface ChannelBindingSummary {
  id: string
  channelTitle: string
  channelUrl?: string | null
  stewardName?: string | null
  allowPmPublish: boolean
}

export interface SeriesPublishingPanelProps {
  seriesId: string
  seriesTitle: string
  episodes: EpisodeBlueprintResponse[]
}

export function SeriesPublishingPanel({
  seriesId,
  seriesTitle,
  episodes,
}: SeriesPublishingPanelProps) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState<SeriesPublishingConfig | null>(null)
  const [premiereHubUrl, setPremiereHubUrl] = useState<string | undefined>()
  const [joinUrl, setJoinUrl] = useState<string | undefined>()
  const [subscribers, setSubscribers] = useState<SubscriberSummary | null>(null)
  const [channelBinding, setChannelBinding] = useState<ChannelBindingSummary | null>(null)

  const [busyEpisodeId, setBusyEpisodeId] = useState<string | null>(null)
  const [syncingPlaylists, setSyncingPlaylists] = useState(false)
  const [backfillingLinks, setBackfillingLinks] = useState(false)

  // Invite importer state
  const [inviteText, setInviteText] = useState('')
  const [inviteLang, setInviteLang] = useState('en')
  const [sendingInvites, setSendingInvites] = useState(false)

  // Quick premiere alert personal note
  const [alertNote, setAlertNote] = useState('')
  const [lastAnnouncement, setLastAnnouncement] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [pubRes, subRes, handoffRes] = await Promise.all([
        fetch(`/api/series/${encodeURIComponent(seriesId)}/publishing`, { cache: 'no-store' }),
        fetch(`/api/series/${encodeURIComponent(seriesId)}/subscribers`, { cache: 'no-store' }),
        fetch(`/api/series/${encodeURIComponent(seriesId)}/publishing/handoff`, { cache: 'no-store' }),
      ])

      const [pubJson, subJson, handoffJson] = await Promise.all([
        pubRes.json().catch(() => ({})),
        subRes.json().catch(() => ({})),
        handoffRes.json().catch(() => ({})),
      ])

      if (pubJson.success && pubJson.publishing) {
        setPublishing(pubJson.publishing)
        setPremiereHubUrl(pubJson.premiereHubUrl)
        setJoinUrl(pubJson.joinUrl)
      }
      if (subJson.success) {
        setSubscribers({
          counts: subJson.counts,
          confirmedByLanguage: subJson.confirmedByLanguage || {},
          subscribers: subJson.subscribers || [],
        })
      }
      if (handoffJson.success) {
        setChannelBinding(handoffJson.channelBinding || null)
      }
    } catch {
      toast.error('Failed to load series publishing settings')
    } finally {
      setLoading(false)
    }
  }, [seriesId])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const copyValue = async (key: string, val: string, label = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(val)
      setCopiedKey(key)
      toast.success(label)
      setTimeout(() => setCopiedKey(null), 2000)
    } catch {
      toast.error('Clipboard access denied')
    }
  }

  const patchPublishing = async (payload: Record<string, unknown>, successMsg?: string) => {
    setSaving(true)
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(seriesId)}/publishing`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Update failed')
      }
      setPublishing(json.publishing)
      setPremiereHubUrl(json.premiereHubUrl)
      setJoinUrl(json.joinUrl)
      if (successMsg) toast.success(successMsg)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update publishing settings')
    } finally {
      setSaving(false)
    }
  }

  const handleSyncYouTubePlaylists = async () => {
    setSyncingPlaylists(true)
    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(seriesId)}/publishing/youtube-playlists`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reuseExistingByTitle: true, syncPublishedEpisodes: true }),
        }
      )
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Playlist sync failed')
      toast.success(`Synced ${json.created?.length || 0} YouTube playlist(s)`)
      await loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'YouTube playlist sync failed')
    } finally {
      setSyncingPlaylists(false)
    }
  }

  const handleBackfillLinks = async () => {
    setBackfillingLinks(true)
    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(seriesId)}/publishing/backfill-links`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      )
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Backfill failed')
      toast.success(`Updated links on ${json.updatedCount || 0} published YouTube episode(s)`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Backfill failed')
    } finally {
      setBackfillingLinks(false)
    }
  }

  const handleGenerateEpisodePackage = async (episodeId: string) => {
    setBusyEpisodeId(episodeId)
    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(seriesId)}/publishing/generate-package`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ episodeId }),
        }
      )
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Package generation failed')
      toast.success('Generated episode metadata, chapter timestamps & social copy')
      await loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Generation failed')
    } finally {
      setBusyEpisodeId(null)
    }
  }

  const handleCreateHandoffLink = async (episodeId: string) => {
    setBusyEpisodeId(episodeId)
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(seriesId)}/publishing/handoff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId, recipientRole: 'steward' }),
      })
      const json = await res.json()
      if (!res.ok || !json.success || !json.deliverUrl) {
        throw new Error(json.error || 'Could not create delivery link')
      }
      await copyValue(`handoff-${episodeId}`, json.deliverUrl, 'Client Delivery & Publish link copied!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create handoff link')
    } finally {
      setBusyEpisodeId(null)
    }
  }

  const handleNotifySubscribers = async (episodeId: string) => {
    setBusyEpisodeId(episodeId)
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(seriesId)}/notifications/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId, personalNote: alertNote.trim() || undefined }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to send alerts')
      if (json.shareAnnouncement) setLastAnnouncement(json.shareAnnouncement)
      toast.success(
        json.recipientCount > 0
          ? `Sent localized premiere alerts to ${json.sentCount}/${json.recipientCount} subscriber(s)`
          : 'No confirmed subscribers yet — WhatsApp / Facebook Group announcement generated below.'
      )
      await loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Alert dispatch failed')
    } finally {
      setBusyEpisodeId(null)
    }
  }

  const handleSendInvites = async () => {
    const rawEmails = inviteText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (rawEmails.length === 0) return
    setSendingInvites(true)
    try {
      const res = await fetch(`/api/series/${encodeURIComponent(seriesId)}/subscribers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invites: rawEmails.map((email) => ({ email, preferredLanguage: inviteLang })),
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Invite failed')
      toast.success(`Sent ${json.sentCount} opt-in invitation email(s)`)
      setInviteText('')
      await loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send invites')
    } finally {
      setSendingInvites(false)
    }
  }

  const handleRevokeChannelBinding = async () => {
    try {
      const res = await fetch(
        `/api/series/${encodeURIComponent(seriesId)}/publishing/handoff?revokeChannel=1`,
        { method: 'DELETE' }
      )
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to disconnect')
      toast.success('Disconnected Series YouTube Channel')
      setChannelBinding(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Disconnect failed')
    }
  }

  if (loading || !publishing) {
    return (
      <div className="flex items-center justify-center py-16 text-gray-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading series publishing controls...
      </div>
    )
  }

  const orderedEpisodes = [...episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)

  return (
    <div className="space-y-6">
      {/* Top Profile & Multi-Playlist Strip */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-gray-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Publishing Mode &amp; Playlists</h3>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" /> : null}
          </div>

          <div className="space-y-2">
            <label className="text-xs text-gray-400">Audience Mode</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'family_legacy', label: 'Family Legacy' },
                  { id: 'creator_public', label: 'Creator Public' },
                  { id: 'brand_studio', label: 'Brand Studio' },
                ] as Array<{ id: SeriesPublishingMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    void patchPublishing(
                      {
                        mode: m.id,
                        searchEngineNoIndex: m.id === 'family_legacy',
                        youtube: {
                          ...publishing.youtube,
                          defaultPrivacy: m.id === 'creator_public' ? 'public' : 'unlisted',
                          hypeCtaEnabled: m.id === 'creator_public',
                        },
                      },
                      `Switched mode to ${m.label}`
                    )
                  }
                  className={cn(
                    'rounded-lg border px-2 py-1.5 text-xs font-medium',
                    publishing.mode === m.id
                      ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-gray-950/60 text-gray-400 hover:text-white'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs text-gray-400">YouTube Playlist Taxonomy</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'single', label: 'Single List' },
                  { id: 'family_branch', label: 'Family Branch' },
                  { id: 'time_period', label: 'Time Period' },
                ] as Array<{ id: SeriesPlaylistTaxonomy; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    void patchPublishing(
                      { applyTaxonomyPreset: t.id },
                      `Applied ${t.label} playlist structure`
                    )
                  }
                  className={cn(
                    'rounded-lg border px-2 py-1.5 text-xs font-medium',
                    publishing.youtube.taxonomy === t.id
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                      : 'border-white/10 bg-gray-950/60 text-gray-400 hover:text-white'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {publishing.youtube.playlists.map((pl) => (
              <span
                key={pl.key}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px]',
                  pl.youtubePlaylistId
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/10 bg-gray-950/60 text-gray-400'
                )}
              >
                {pl.label.replace(`${seriesTitle} — `, '')}
                {pl.youtubePlaylistId ? ' ✓' : ''}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleSyncYouTubePlaylists()}
              disabled={syncingPlaylists}
              className="border-white/15 text-xs"
            >
              {syncingPlaylists ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Youtube className="mr-1.5 h-3.5 w-3.5 text-red-400" />
              )}
              Sync Playlists
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleBackfillLinks()}
              disabled={backfillingLinks}
              className="border-white/15 text-xs"
            >
              {backfillingLinks ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              )}
              Backfill Links
            </Button>
          </div>

          {publishing.mode === 'creator_public' ? (
            <div className="mt-2 space-y-2 rounded-lg border border-indigo-500/30 bg-indigo-950/25 p-3">
              <label className="flex items-start gap-2 text-xs text-indigo-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishing.youtube.hypeCtaEnabled !== false}
                  onChange={(e) =>
                    void patchPublishing(
                      {
                        youtube: {
                          ...publishing.youtube,
                          hypeCtaEnabled: e.target.checked,
                        },
                      },
                      e.target.checked
                        ? 'Enabled 7-Day YouTube Hype CTA in Premiere Emails'
                        : 'Disabled YouTube Hype CTA'
                    )
                  }
                  className="mt-0.5 rounded border-indigo-400/40"
                />
                <span>
                  <strong className="font-semibold text-white">7-Day YouTube Hype Launch CTA:</strong>{' '}
                  Ask subscribed fans in Premiere Emails to tap free <em>Hype</em> on YouTube in
                  Hour 1 to accelerate small-channel leaderboard discovery.
                </span>
              </label>

              {publishing.youtube.syntheticMediaDisclosureReminder !== false ? (
                <div className="rounded-md border border-amber-400/25 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-100">
                  <strong className="font-semibold text-amber-200">
                    YouTube Policy &amp; RPM Guardrail:
                  </strong>{' '}
                  Check YouTube&rsquo;s <em>Altered / Synthetic Content</em> box on realistic AI
                  uploads (zero reach penalty) and keep action violence stylized to protect full
                  Tier-1 Smart TV ad RPM.
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Series Join Code & Premiere Hub */}
        <div className="rounded-xl border border-white/10 bg-gray-900/60 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Series Join Code &amp; Premiere Hub</h3>

          {publishing.joinCode?.code ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-emerald-300">
                  {publishing.joinCode.code}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    joinUrl && void copyValue('joinUrl', joinUrl, 'Series Join URL copied!')
                  }
                  className="inline-flex items-center gap-1 text-xs text-emerald-200 hover:text-white"
                >
                  {copiedKey === 'joinUrl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy Join Link
                </button>
              </div>
              <p className="text-[11px] text-gray-400">
                Automatically embedded in YouTube descriptions so the next family member can add a
                chapter to this series.
              </p>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={() =>
                void patchPublishing({ generateJoinCode: true }, 'Generated Series Join Code')
              }
              className="w-full bg-emerald-600 hover:bg-emerald-500 text-xs"
            >
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              Generate Series Join Code
            </Button>
          )}

          {premiereHubUrl ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-gray-950/60 px-3 py-2 text-xs">
              <span className="truncate text-gray-300">{premiereHubUrl}</span>
              <a
                href={premiereHubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-cyan-300 hover:text-cyan-200"
              >
                Open <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Create a Series Share link in the Series Bible tab to activate the public Premiere Hub URL.
            </p>
          )}

          {channelBinding ? (
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-cyan-200">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{channelBinding.channelTitle}</span>
                </div>
                <p className="text-[11px] text-gray-400">
                  {channelBinding.allowPmPublish
                    ? 'Steward-Authorized PM Publish enabled'
                    : 'Steward Self-Publish Handoff'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRevokeChannelBinding()}
                className="rounded-md p-1.5 text-gray-400 hover:bg-white/10 hover:text-red-300"
                title="Disconnect Series Channel"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-gray-500">
              No client YouTube channel bound yet — mint a Client Publish Link on any episode below.
            </p>
          )}
        </div>

        {/* Subscribers & Invite Importer */}
        <div className="rounded-xl border border-white/10 bg-gray-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Users className="h-4 w-4 text-cyan-400" />
              Channel Subscribers
            </h3>
            <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-xs font-semibold text-cyan-300">
              {subscribers?.counts.confirmed || 0} confirmed
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-400">
            <span>{subscribers?.counts.pending || 0} pending opt-in</span>
            {Object.entries(subscribers?.confirmedByLanguage || {}).map(([lang, count]) => (
              <span
                key={lang}
                className="rounded-md border border-white/10 bg-gray-950/70 px-1.5 py-0.5 uppercase text-gray-300"
              >
                {lang}: {count}
              </span>
            ))}
          </div>

          <textarea
            rows={2}
            value={inviteText}
            onChange={(e) => setInviteText(e.target.value)}
            placeholder="Invite family or friends (comma or newline separated emails)..."
            className="w-full rounded-lg border border-white/10 bg-gray-950/80 px-3 py-2 text-xs text-white placeholder:text-gray-500"
          />

          <div className="flex items-center gap-2">
            <select
              value={inviteLang}
              onChange={(e) => setInviteLang(e.target.value)}
              className="rounded-lg border border-white/10 bg-gray-950/80 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="pt">Português</option>
              <option value="hi">हिन्दी</option>
              <option value="zh">中文</option>
              <option value="ar">العربية</option>
              <option value="th">ไทย</option>
            </select>
            <Button
              size="sm"
              onClick={() => void handleSendInvites()}
              disabled={sendingInvites || !inviteText.trim()}
              className="flex-1 bg-cyan-600 hover:bg-cyan-500 text-xs"
            >
              {sendingInvites ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="mr-1.5 h-3.5 w-3.5" />
              )}
              Send Opt-In Invites
            </Button>
          </div>
        </div>
      </div>

      {/* Episode Shipping Matrix */}
      <div className="rounded-xl border border-white/10 bg-gray-900/60 overflow-hidden">
        <div className="border-b border-white/10 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Episode Distribution Matrix</h3>
            <p className="text-xs text-gray-400">
              Package episode descriptions/timestamps, mint zero-login Client Publish Links, and
              send localized episode alerts.
            </p>
          </div>
          <input
            value={alertNote}
            onChange={(e) => setAlertNote(e.target.value)}
            placeholder="Optional personal note for next subscriber alert..."
            className="w-full sm:w-72 rounded-lg border border-white/10 bg-gray-950/80 px-3 py-1.5 text-xs text-white placeholder:text-gray-500"
          />
        </div>

        <div className="divide-y divide-white/10">
          {orderedEpisodes.length === 0 ? (
            <div className="p-6 text-center text-sm text-gray-400">
              Generate episode blueprints first to manage series distribution.
            </div>
          ) : (
            orderedEpisodes.map((ep) => {
              const rec = publishing.episodes[ep.id]
              const isBusy = busyEpisodeId === ep.id
              return (
                <div
                  key={ep.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                        Ep. {ep.episodeNumber}
                      </span>
                      <span className="text-sm font-medium text-white truncate">{ep.title}</span>
                      {rec?.youtube?.videoUrl ? (
                        <a
                          href={rec.youtube.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-200"
                        >
                          YouTube ✓
                        </a>
                      ) : null}
                      {rec?.metadataByLanguage && Object.keys(rec.metadataByLanguage).length > 0 ? (
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                          Packaged ({Object.keys(rec.metadataByLanguage).join(', ').toUpperCase()})
                        </span>
                      ) : null}
                      {rec?.lastNotifiedAt ? (
                        <span className="rounded-full border border-cyan-400/30 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                          Notified {rec.lastNotifiedCount ?? 0}
                        </span>
                      ) : null}
                    </div>
                    {ep.logline ? (
                      <p className="text-xs text-gray-400 line-clamp-1">{ep.logline}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => void handleGenerateEpisodePackage(ep.id)}
                      className="border-white/15 text-xs"
                    >
                      {isBusy ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="mr-1.5 h-3.5 w-3.5 text-amber-300" />
                      )}
                      Package Copy
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => void handleCreateHandoffLink(ep.id)}
                      className="border-white/15 text-xs"
                    >
                      <Link2 className="mr-1.5 h-3.5 w-3.5 text-emerald-300" />
                      Client Publish Link
                    </Button>

                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleNotifySubscribers(ep.id)}
                      className="bg-cyan-600 hover:bg-cyan-500 text-xs"
                    >
                      <Bell className="mr-1.5 h-3.5 w-3.5" />
                      Notify
                    </Button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {lastAnnouncement ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-300">
              1-Tap WhatsApp / Private Facebook Group Announcement
            </span>
            <button
              type="button"
              onClick={() =>
                void copyValue('announcement', lastAnnouncement, 'Share announcement copied!')
              }
              className="inline-flex items-center gap-1 text-xs text-emerald-200 hover:text-white"
            >
              {copiedKey === 'announcement' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Announcement
            </button>
          </div>
          <p className="whitespace-pre-wrap text-xs text-gray-200">{lastAnnouncement}</p>
        </div>
      ) : null}
    </div>
  )
}

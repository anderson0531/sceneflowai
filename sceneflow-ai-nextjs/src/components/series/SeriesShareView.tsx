'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Film,
  Globe,
  Loader2,
  Pause,
  Play,
  Share2,
  Sparkles,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { RTL_LOCALES } from '@/i18n/locale'
import { BlueprintShareLanguageControls } from '@/components/blueprint/BlueprintShareLanguageControls'
import {
  normalizeSeriesShareLanguage,
  useShareSeriesTranslation,
  type SeriesShareUiKey,
} from '@/lib/series/useShareSeriesTranslation'
import type { PublicSeriesEpisode, PublicSeriesShare } from '@/lib/series/publicShare'

type TabId = 'overview' | 'episodes' | 'cast'

const SUBSCRIBER_LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'pt', label: 'Português' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'zh', label: '中文' },
  { code: 'ar', label: 'العربية' },
  { code: 'th', label: 'ไทย' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
] as const

function formatTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`
}

function ListenButton({
  token,
  section,
  episodeNumber,
  language,
  listenLabel = 'Listen',
  stopLabel = 'Stop',
}: {
  token: string
  section: 'overview' | 'episode' | 'cast'
  episodeNumber?: number
  language: string
  listenLabel?: string
  stopLabel?: string
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const readySrcRef = useRef<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    audioRef.current?.pause()
    audioRef.current = null
    readySrcRef.current = null
    setPlaying(false)
    setError(null)
    return () => {
      audioRef.current?.pause()
      audioRef.current = null
      readySrcRef.current = null
    }
  }, [section, episodeNumber, language])

  const stop = () => {
    audioRef.current?.pause()
    audioRef.current = null
    setPlaying(false)
  }

  const startPlayback = async (src: string) => {
    const audio = new Audio(src)
    audioRef.current = audio
    audio.onended = () => setPlaying(false)
    audio.onerror = () => setPlaying(false)
    try {
      await audio.play()
      setPlaying(true)
    } catch (playErr) {
      // If autoplay was blocked after an async synthesis wait, keep the URL ready
      // so a single tap plays immediately without re-fetching.
      if (playErr instanceof DOMException && playErr.name === 'NotAllowedError') {
        setError('Audio ready — click Listen again to play')
        setPlaying(false)
        return
      }
      throw playErr
    }
  }

  const play = async () => {
    if (playing) {
      stop()
      return
    }
    if (readySrcRef.current) {
      setError(null)
      try {
        await startPlayback(readySrcRef.current)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not play this section')
        setPlaying(false)
      }
      return
    }
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(`/api/series/share/${encodeURIComponent(token)}/narration`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section, episodeNumber, language }),
      })
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error || 'Could not play this section')
      }
      const contentType = response.headers.get('content-type') || ''
      const src = contentType.includes('audio')
        ? URL.createObjectURL(await response.blob())
        : ((await response.json()) as { audioUrl?: string }).audioUrl
      if (!src) throw new Error('Could not play this section')
      readySrcRef.current = src
      await startPlayback(src)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not play this section')
      setPlaying(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void play()}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/20 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : playing ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5" />
        )}
        {playing ? stopLabel : listenLabel}
      </button>
      {error ? <p className="max-w-[16rem] text-right text-[11px] text-red-300">{error}</p> : null}
    </div>
  )
}

function EpisodePremierePlayer({
  episode,
  seriesTitle,
  selectedLanguage,
  onSelectLanguage,
  joinCode,
  joinUrl,
  tUi,
}: {
  episode: PublicSeriesEpisode
  seriesTitle: string
  selectedLanguage: string
  onSelectLanguage: (lang: string) => void
  joinCode?: string
  joinUrl?: string
  tUi: (key: SeriesShareUiKey) => string
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [copiedShare, setCopiedShare] = useState(false)

  const streamLanguages = useMemo(
    () => Object.keys(episode.watchUrlsByLanguage || {}),
    [episode.watchUrlsByLanguage]
  )
  const activeStreamUrl =
    episode.watchUrlsByLanguage?.[selectedLanguage] ||
    (streamLanguages.length > 0 ? episode.watchUrlsByLanguage?.[streamLanguages[0]] : undefined)

  const isDirectVideoFile =
    Boolean(activeStreamUrl) && /\.(mp4|webm|mov)(\?|$)/i.test(activeStreamUrl || '')

  const handleSeekChapter = (startSec: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = startSec
      void videoRef.current.play().catch(() => {})
    }
  }

  const handleCopySharePack = async () => {
    const shareUrl =
      typeof window !== 'undefined' ? window.location.href : episode.youtubeVideoUrl || ''
    const copyText =
      episode.socialPostCopy ||
      [
        `${seriesTitle} — Episode ${episode.episodeNumber}: ${episode.title}`,
        episode.logline,
        shareUrl ? `Watch here: ${shareUrl}` : undefined,
        joinCode && joinUrl ? `Add a chapter: ${joinUrl} (Code: ${joinCode})` : undefined,
      ]
        .filter(Boolean)
        .join('\n\n')

    try {
      await navigator.clipboard.writeText(copyText)
      setCopiedShare(true)
      setTimeout(() => setCopiedShare(false), 2500)
    } catch {
      /* ignore clipboard restrictions */
    }
  }

  if (!episode.published) return null

  return (
    <div className="mb-6 overflow-hidden rounded-2xl border border-white/10 bg-slate-900/80">
      <div className="relative aspect-video w-full bg-black">
        {isDirectVideoFile && activeStreamUrl ? (
          <video
            ref={videoRef}
            key={activeStreamUrl}
            src={activeStreamUrl}
            poster={episode.thumbnailUrl}
            controls
            playsInline
            className="h-full w-full object-contain"
          />
        ) : episode.youtubeVideoId ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(episode.youtubeVideoId)}?rel=0`}
            title={`${seriesTitle} — Episode ${episode.episodeNumber}: ${episode.title}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : activeStreamUrl ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            {episode.thumbnailUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={episode.thumbnailUrl}
                alt={episode.title}
                className="max-h-48 rounded-lg border border-white/10 object-cover"
              />
            ) : null}
            <a
              href={activeStreamUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Play className="h-4 w-4" />
              {tUi('watchEpisodeStream')}
            </a>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {streamLanguages.length > 1 ? (
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-slate-400" />
              {streamLanguages.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onSelectLanguage(lang)}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-xs font-medium uppercase',
                    selectedLanguage === lang
                      ? 'border-amber-300/60 bg-amber-400/20 text-amber-100'
                      : 'border-white/10 text-slate-400 hover:text-white'
                  )}
                >
                  {lang}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopySharePack()}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            {copiedShare ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                {tUi('copiedSharePost')}
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                {tUi('copySharePost')}
              </>
            )}
          </button>

          {episode.youtubeVideoUrl ? (
            <a
              href={episode.youtubeVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
            >
              {tUi('watchOnYouTube')}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      </div>

      {episode.chapters && episode.chapters.length > 0 ? (
        <div className="border-t border-white/10 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {tUi('chapters')}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {episode.chapters.map((ch, idx) => (
              <button
                key={`${ch.startSec}-${idx}`}
                type="button"
                onClick={() => handleSeekChapter(ch.startSec)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-slate-200 hover:border-amber-400/40 hover:text-white"
              >
                <span className="font-mono text-[11px] text-amber-300">
                  {formatTimestamp(ch.startSec)}
                </span>
                <span>{ch.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function SeriesShareView({
  token,
  share,
  initialEpisodeNumber,
  initialLanguage,
}: {
  token: string
  share: PublicSeriesShare
  initialEpisodeNumber?: number
  initialLanguage?: string
}) {
  const hasAnyPublished = useMemo(
    () => share.episodes.some((ep) => Boolean(ep.published)),
    [share.episodes]
  )

  const defaultTab: TabId =
    initialEpisodeNumber || hasAnyPublished ? 'episodes' : 'overview'

  const [tab, setTab] = useState<TabId>(defaultTab)
  const [episodeNumber, setEpisodeNumber] = useState<number | null>(
    initialEpisodeNumber ??
      share.episodes.find((ep) => ep.published)?.episodeNumber ??
      share.episodes[0]?.episodeNumber ??
      null
  )
  const [selectedLanguage, setSelectedLanguage] = useState<string>(() =>
    normalizeSeriesShareLanguage(initialLanguage || share.publishing?.defaultLanguages?.[0] || 'en')
  )

  // Subscriber opt-in bar state
  const [subEmail, setSubEmail] = useState('')
  const [subName, setSubName] = useState('')
  const [subLang, setSubLang] = useState<string>(() =>
    normalizeSeriesShareLanguage(initialLanguage || share.publishing?.defaultLanguages?.[0] || 'en')
  )
  const [submittingSub, setSubmittingSub] = useState(false)
  const [subFeedback, setSubFeedback] = useState<{
    kind: 'success' | 'error'
    text: string
  } | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  const handleLanguageChange = (nextLang: string) => {
    const normalized = normalizeSeriesShareLanguage(nextLang)
    setSelectedLanguage(normalized)
    if (SUBSCRIBER_LANGUAGE_OPTIONS.some((opt) => opt.code === normalized)) {
      setSubLang(normalized)
    }
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href)
        if (normalized === 'en') {
          url.searchParams.delete('lang')
        } else {
          url.searchParams.set('lang', normalized)
        }
        window.history.replaceState(null, '', url.toString())
      } catch {
        /* ignore history errors */
      }
    }
  }

  const { localizedShare, tUi, isTranslating, normalizedLanguage } = useShareSeriesTranslation({
    share,
    targetLanguage: selectedLanguage,
  })
  const dir = RTL_LOCALES.has(normalizedLanguage) ? 'rtl' : 'ltr'

  useEffect(() => {
    if (!share.publishing?.searchEngineNoIndex || typeof document === 'undefined') return
    let meta = document.querySelector('meta[name="robots"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.setAttribute('name', 'robots')
      document.head.appendChild(meta)
    }
    meta.setAttribute('content', 'noindex, nofollow')
  }, [share.publishing?.searchEngineNoIndex])

  const episode =
    localizedShare.episodes.find((item) => item.episodeNumber === episodeNumber) ??
    localizedShare.episodes[0]

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: tUi('overview') },
    {
      id: 'episodes',
      label: `${tUi('episodes')}${localizedShare.episodes.length ? ` · ${localizedShare.episodes.length}` : ''}`,
    },
    { id: 'cast', label: tUi('cast') },
  ]

  const branding = localizedShare.publishing?.branding
  const accentColor = branding?.accentColor || '#f59e0b'
  const showSubscribeBar = Boolean(localizedShare.publishing?.allowPublicSubscriptions)
  const activePlaylists = useMemo(
    () => (localizedShare.publishing?.playlists || []).filter((pl) => Boolean(pl.url)),
    [localizedShare.publishing?.playlists]
  )

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!subEmail.trim()) return
    setSubmittingSub(true)
    setSubFeedback(null)
    try {
      const res = await fetch(`/api/series/share/${encodeURIComponent(token)}/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: subEmail.trim(),
          displayName: subName.trim() || undefined,
          preferredLanguage: subLang,
        }),
      })
      const json = (await res.json()) as { success?: boolean; message?: string; error?: string }
      if (!res.ok || !json.success) {
        setSubFeedback({ kind: 'error', text: json.error || 'Could not subscribe right now.' })
      } else {
        setSubFeedback({
          kind: 'success',
          text:
            json.message ||
            'Check your inbox and click the confirmation link to receive episode alerts.',
        })
        setSubEmail('')
        setSubName('')
      }
    } catch {
      setSubFeedback({ kind: 'error', text: 'Network error. Please try again.' })
    } finally {
      setSubmittingSub(false)
    }
  }

  const handleCopyJoinCode = async () => {
    if (!share.publishing?.joinCode) return
    try {
      await navigator.clipboard.writeText(share.publishing.joinCode)
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      /* ignore clipboard restrictions */
    }
  }

  return (
    <div dir={dir} className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-white/10 bg-slate-950/90">
        <div className="mx-auto flex max-w-5xl flex-wrap items-start justify-between gap-4 px-4 py-8 sm:px-6">
          <div className="flex min-w-0 items-start gap-4">
            {branding?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.logoUrl}
                alt={branding.studioName || localizedShare.title}
                className="h-12 w-12 shrink-0 rounded-xl border border-white/15 object-cover"
              />
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15"
                style={
                  branding?.accentColor
                    ? { borderColor: `${accentColor}55`, backgroundColor: `${accentColor}22` }
                    : undefined
                }
              >
                {hasAnyPublished ? (
                  <Film className="h-6 w-6 text-amber-300" />
                ) : (
                  <BookOpen className="h-6 w-6 text-amber-300" />
                )}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300">
                {branding?.studioName ||
                  (hasAnyPublished ? tUi('seriesPremiereHub') : tUi('seriesBible'))}
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight">{localizedShare.title}</h1>
              {localizedShare.logline ? (
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
                  {localizedShare.logline}
                </p>
              ) : null}
              <p className="mt-3 text-xs text-slate-500">
                {localizedShare.genre ? `${localizedShare.genre} · ` : ''}
                {localizedShare.episodes.length}{' '}
                {localizedShare.episodes.length === 1
                  ? tUi('episodeSingular')
                  : tUi('episodesPlural')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BlueprintShareLanguageControls
              language={normalizedLanguage}
              onLanguageChange={handleLanguageChange}
              enableGoogleTranslate={false}
              compact
            />
            {isTranslating ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/30 bg-purple-500/10 px-2.5 py-1 text-[11px] text-purple-200">
                <Loader2 className="h-3 w-3 animate-spin" />
                {tUi('translating')}
              </span>
            ) : null}
            {tab === 'overview' ? (
              <ListenButton
                token={token}
                section="overview"
                language={normalizedLanguage}
                listenLabel={tUi('listen')}
                stopLabel={tUi('stop')}
              />
            ) : null}
            {tab === 'episodes' && episode ? (
              <ListenButton
                token={token}
                section="episode"
                episodeNumber={episode.episodeNumber}
                language={normalizedLanguage}
                listenLabel={tUi('listen')}
                stopLabel={tUi('stop')}
              />
            ) : null}
            {tab === 'cast' && localizedShare.characters.length > 0 ? (
              <ListenButton
                token={token}
                section="cast"
                language={normalizedLanguage}
                listenLabel={tUi('listen')}
                stopLabel={tUi('stop')}
              />
            ) : null}
          </div>
        </div>
        <nav aria-label="Series review" className="mx-auto flex max-w-5xl gap-2 px-4 pb-4 sm:px-6">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-medium',
                tab === item.id
                  ? 'border-amber-300/50 bg-amber-400/15 text-amber-100'
                  : 'border-white/10 text-slate-400 hover:text-white'
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
        {showSubscribeBar ? (
          <section className="rounded-2xl border border-cyan-500/25 bg-gradient-to-r from-slate-900/90 via-slate-900/80 to-cyan-950/30 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Bell className="h-4 w-4 text-cyan-400" />
                <h2 className="text-sm font-semibold text-white">
                  {localizedShare.publishing?.mode === 'family_legacy'
                    ? tUi('subscribeFamilyHeading')
                    : tUi('subscribeHeading')}
                </h2>
              </div>
              <span className="text-xs text-slate-400">{tUi('subscribeSubtitle')}</span>
            </div>

            <form
              onSubmit={(e) => void handleSubscribe(e)}
              className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_0.85fr_auto_auto]"
            >
              <input
                type="email"
                required
                value={subEmail}
                onChange={(e) => setSubEmail(e.target.value)}
                placeholder="Your email address"
                aria-label="Email address"
                className="rounded-xl border border-white/10 bg-slate-950/80 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              <input
                type="text"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder="First name (optional)"
                aria-label="First name"
                className="rounded-xl border border-white/10 bg-slate-950/80 px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
              <select
                value={subLang}
                onChange={(e) => setSubLang(e.target.value)}
                aria-label="Preferred language"
                className="rounded-xl border border-white/10 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
              >
                {SUBSCRIBER_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={submittingSub}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500 disabled:opacity-60"
              >
                {submittingSub ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {tUi('subscribe')}
              </button>
            </form>

            {subFeedback ? (
              <p
                className={cn(
                  'mt-3 text-xs',
                  subFeedback.kind === 'success' ? 'text-emerald-300' : 'text-red-300'
                )}
              >
                {subFeedback.text}
              </p>
            ) : null}
          </section>
        ) : null}

        {tab === 'overview' ? (
          <div className="grid gap-4">
            {localizedShare.synopsis ? (
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                  {tUi('synopsis')}
                </h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                  {localizedShare.synopsis}
                </p>
              </section>
            ) : null}
            {localizedShare.setting ? (
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                  {tUi('setting')}
                </h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                  {localizedShare.setting}
                </p>
              </section>
            ) : null}
            {localizedShare.protagonist?.name ? (
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                  {tUi('protagonist')}
                </h2>
                <p className="mt-3 text-lg font-medium">{localizedShare.protagonist.name}</p>
                {localizedShare.protagonist.goal ? (
                  <p className="mt-1 text-sm text-slate-300">{localizedShare.protagonist.goal}</p>
                ) : null}
              </section>
            ) : null}
            {activePlaylists.length > 0 ? (
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                  {tUi('youtubePlaylists')}
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activePlaylists.map((pl) => (
                    <a
                      key={pl.key}
                      href={pl.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400/40 hover:text-white"
                    >
                      {pl.label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              </section>
            ) : null}
            {!localizedShare.synopsis &&
            !localizedShare.setting &&
            !localizedShare.protagonist?.name ? (
              <p className="text-sm text-slate-400">{tUi('overviewWriting')}</p>
            ) : null}
          </div>
        ) : null}

        {tab === 'episodes' ? (
          localizedShare.episodes.length === 0 || !episode ? (
            <p className="text-sm text-slate-400">{tUi('episodesPending')}</p>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
              <ol className="space-y-2">
                {localizedShare.episodes.map((item) => {
                  const current = item.episodeNumber === episode.episodeNumber
                  return (
                    <li key={item.episodeNumber}>
                      <button
                        type="button"
                        onClick={() => setEpisodeNumber(item.episodeNumber)}
                        aria-current={current ? 'true' : undefined}
                        className={cn(
                          'w-full rounded-xl border px-3 py-3 text-left',
                          current
                            ? 'border-amber-300/40 bg-amber-400/10'
                            : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] uppercase tracking-wide text-slate-500">
                            {tUi('episode')} {item.episodeNumber}
                          </p>
                          {item.published ? (
                            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">
                              {tUi('watch')}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm font-medium text-white">{item.title}</p>
                      </button>
                    </li>
                  )
                })}
              </ol>
              <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
                <EpisodePremierePlayer
                  episode={episode}
                  seriesTitle={localizedShare.title}
                  selectedLanguage={normalizedLanguage}
                  onSelectLanguage={handleLanguageChange}
                  joinCode={localizedShare.publishing?.joinCode}
                  joinUrl={localizedShare.publishing?.joinUrl}
                  tUi={tUi}
                />
                <p className="text-[11px] uppercase tracking-widest text-amber-300">
                  {tUi('episode')} {episode.episodeNumber}
                </p>
                <h2 className="mt-2 text-2xl font-semibold">{episode.title}</h2>
                {episode.logline ? (
                  <p className="mt-3 text-sm leading-relaxed text-slate-200">{episode.logline}</p>
                ) : null}
                {episode.synopsis ? (
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                    {episode.synopsis}
                  </p>
                ) : null}
                {episode.beats.length > 0 ? (
                  <ol className="mt-6 space-y-4">
                    {episode.beats.map((beat) => (
                      <li key={`${beat.beatNumber}-${beat.title}`}>
                        <p className="text-sm font-medium text-white">
                          {beat.beatNumber > 0 ? `${beat.beatNumber}. ` : ''}
                          {beat.title}
                          {beat.act ? (
                            <span className="ml-2 text-xs text-slate-500">
                              {tUi('act')} {beat.act}
                            </span>
                          ) : null}
                        </p>
                        {beat.description ? (
                          <p className="mt-1 text-sm text-slate-400">{beat.description}</p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {episode.hook ? (
                  <p className="mt-6 border-t border-white/10 pt-4 text-sm text-slate-200">
                    <span className="font-medium text-amber-200">{tUi('hook')} </span>
                    {episode.hook}
                  </p>
                ) : null}
              </article>
            </div>
          )
        ) : null}

        {tab === 'cast' ? (
          localizedShare.characters.length === 0 ? (
            <p className="text-sm text-slate-400">{tUi('castPending')}</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {localizedShare.characters.map((character) => (
                <li
                  key={character.name}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"
                >
                  <p className="text-base font-medium">{character.name}</p>
                  <p className="mt-1 text-xs capitalize text-amber-200/80">{character.role}</p>
                  {character.description ? (
                    <p className="mt-3 text-sm leading-relaxed text-slate-300">
                      {character.description}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        ) : null}

        {localizedShare.publishing?.joinCode && localizedShare.publishing?.joinUrl ? (
          <section className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                {localizedShare.publishing.mode === 'family_legacy'
                  ? tUi('addFamilyChapter')
                  : tUi('contributeSeries')}
              </div>
              <p className="text-sm text-slate-200">
                {localizedShare.publishing.joinCtaText ||
                  `Want to add another chapter to ${localizedShare.title}?`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyJoinCode()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-slate-900/80 px-3 py-2 font-mono text-xs text-emerald-200 hover:bg-slate-900"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {localizedShare.publishing.joinCode}
              </button>
              <a
                href={localizedShare.publishing.joinUrl}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                {tUi('startChapter')}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  )
}

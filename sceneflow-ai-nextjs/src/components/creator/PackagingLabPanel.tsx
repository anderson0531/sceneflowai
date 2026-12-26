'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  Loader2,
  Moon,
  Sparkles,
  Sun,
  Type,
  Upload,
  Wand2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  evaluatePackagingHeuristics,
  PACKAGING_ARCHETYPES,
  PACKAGING_TYPOGRAPHY_STYLES,
  type PackagingArchetypeId,
  type PackagingTextPlacement,
  type PackagingTypographyStyleId,
} from '@/lib/creator/packagingLab'
import { loadLocalBrandKit, saveLocalBrandKit } from '@/lib/creator/brandKit'

export interface PackagingPlateOption {
  archetype: PackagingArchetypeId
  label: string
  referenceStyle: string
  recommendedPlacement: PackagingTextPlacement
  imageUrl: string
}

export interface PackagingAuditResult {
  overallCtrScore: number
  scores: {
    curiosityGap: number
    mobileLegibility: number
    authenticityAntiSlop: number
    nonRedundancy: number
    hookPayoffMatch: number
  }
  verdict: string
  improvements: string[]
  titleVariants: Array<{
    title: string
    thumbnailText: string
    angle: string
  }>
  rewrittenFirst15sHook?: string
}

export interface PackagingLabPanelProps {
  projectId: string
  projectTitle?: string
  episodeSynopsis?: string
  openingHookScript?: string
  language?: string
  hostPortraitCandidates?: Array<{ name: string; imageUrl: string }>
  studioLocationCandidates?: Array<{ name: string; imageUrl: string }>
  initialTitle?: string
  initialThumbnailUrl?: string
  onSaveToYoutubeBundle: (payload: {
    language: string
    title: string
    thumbnailUrl: string
    thumbnailHeadline: string
    basePhotoUrl: string
  }) => Promise<void> | void
}

/**
 * Shared crisp high-DPI vector thumbnail compositor (also reused by Global Channel Autopilot
 * to render native-script localized thumbnails with ZERO AI-garbled characters!).
 */
export async function renderEditorialThumbnailCanvas(params: {
  canvas: HTMLCanvasElement
  photoUrl: string
  headline: string
  accentWord?: string
  styleId: PackagingTypographyStyleId
  placement: PackagingTextPlacement
  scrimStrength?: number
  vignetteStrength?: number
  channelBadge?: string
}): Promise<string | null> {
  const {
    canvas,
    photoUrl,
    headline,
    accentWord = '',
    styleId,
    placement,
    scrimStrength = 0.72,
    vignetteStrength = 0.35,
    channelBadge = '',
  } = params
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const W = 1280
  const H = 720
  canvas.width = W
  canvas.height = H

  // Dark editorial studio base
  ctx.fillStyle = '#090B10'
  ctx.fillRect(0, 0, W, H)

  // Draw photographic base (proxied cleanly via /api/proxy/image when remote CORS applies)
  if (photoUrl) {
    const safeUrl =
      photoUrl.startsWith('data:') || photoUrl.startsWith('blob:') || photoUrl.startsWith('/')
        ? photoUrl
        : `/api/proxy/image?url=${encodeURIComponent(photoUrl)}`
    await new Promise<void>((resolve) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight)
        const targetAspect = W / H
        let sx = 0
        let sy = 0
        let sw = img.naturalWidth
        let sh = img.naturalHeight
        if (imgAspect > targetAspect) {
          sw = img.naturalHeight * targetAspect
          sx = (img.naturalWidth - sw) / 2
        } else {
          sh = img.naturalWidth / targetAspect
          sy = (img.naturalHeight - sh) / 2
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H)
        resolve()
      }
      img.onerror = () => resolve()
      img.src = safeUrl
    })
  }

  // Subtle cinema vignette
  if (vignetteStrength > 0.01) {
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, H * 0.3, W * 0.5, H * 0.5, W * 0.72)
    vig.addColorStop(0, 'rgba(0,0,0,0)')
    vig.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, vignetteStrength)})`)
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, W, H)
  }

  const style = PACKAGING_TYPOGRAPHY_STYLES[styleId] ?? PACKAGING_TYPOGRAPHY_STYLES.mkbhd_clean
  const cleanHeadline = headline.trim()

  if (cleanHeadline) {
    // Directional negative-space gradient scrim so typography pops without tacky boxes/strokes
    if (placement === 'left') {
      const grad = ctx.createLinearGradient(0, 0, W * 0.62, 0)
      grad.addColorStop(0, `rgba(5,7,12,${Math.min(0.92, scrimStrength)})`)
      grad.addColorStop(0.62, `rgba(5,7,12,${Math.min(0.65, scrimStrength * 0.65)})`)
      grad.addColorStop(1, 'rgba(5,7,12,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, H)
    } else if (placement === 'right') {
      const grad = ctx.createLinearGradient(W, 0, W * 0.38, 0)
      grad.addColorStop(0, `rgba(5,7,12,${Math.min(0.92, scrimStrength)})`)
      grad.addColorStop(0.62, `rgba(5,7,12,${Math.min(0.65, scrimStrength * 0.65)})`)
      grad.addColorStop(1, 'rgba(5,7,12,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, H)
    } else {
      const grad = ctx.createLinearGradient(0, H, 0, H * 0.38)
      grad.addColorStop(0, `rgba(5,7,12,${Math.min(0.94, scrimStrength + 0.1)})`)
      grad.addColorStop(0.6, `rgba(5,7,12,${Math.min(0.55, scrimStrength * 0.55)})`)
      grad.addColorStop(1, 'rgba(5,7,12,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, W, H)
    }

    const displayHeadline = style.uppercase ? cleanHeadline.toUpperCase() : cleanHeadline
    const words = displayHeadline.split(/\s+/).filter(Boolean)
    const lines: string[] = []
    if (words.length <= 2) {
      lines.push(words.join(' '))
    } else if (words.length <= 4) {
      const mid = Math.ceil(words.length / 2)
      lines.push(words.slice(0, mid).join(' '))
      lines.push(words.slice(mid).join(' '))
    } else {
      lines.push(words.slice(0, 2).join(' '))
      lines.push(words.slice(2, 4).join(' '))
      lines.push(words.slice(4, 6).join(' '))
    }

    const fontSize = lines.length === 1 ? 116 : lines.length === 2 ? 98 : 82
    const lineHeight = Math.round(fontSize * 1.08)
    ctx.font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`
    ctx.textBaseline = 'middle'

    const padX = 76
    const totalBlockH = lines.length * lineHeight
    let startY = H * 0.5 - totalBlockH / 2 + lineHeight * 0.5
    if (placement === 'bottom_left') {
      // Always keep clear of bottom-right duration pill!
      startY = H - 72 - totalBlockH + lineHeight * 0.5
    } else if (placement === 'right') {
      // Shift slightly higher on right side to clear bottom-right YouTube timestamp pill
      startY = H * 0.44 - totalBlockH / 2 + lineHeight * 0.5
    }

    // Optional clean editorial eyebrow badge
    if (channelBadge.trim()) {
      const badgeText = channelBadge.trim().toUpperCase()
      ctx.save()
      ctx.font = `700 22px ${style.fontFamily}`
      ctx.fillStyle = style.accentColor
      const bx = placement === 'right' ? W - padX : padX
      ctx.textAlign = placement === 'right' ? 'right' : 'left'
      ctx.fillText(badgeText, bx, startY - lineHeight * 0.72)
      ctx.restore()
    }

    const normAccent = accentWord.trim().toLowerCase()

    lines.forEach((line, lineIdx) => {
      const y = startY + lineIdx * lineHeight
      const lineWords = line.split(' ')
      const isRight = placement === 'right'
      const totalWidth = ctx.measureText(line).width
      let cursorX = isRight ? W - padX - totalWidth : padX

      ctx.save()
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)'
      ctx.shadowBlur = 18
      ctx.shadowOffsetY = 6
      ctx.textAlign = 'left'

      lineWords.forEach((word, wIdx) => {
        const cleanW = word.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
        const isAccented =
          (normAccent && cleanW.includes(normAccent)) ||
          (!normAccent && lines.length > 1 && lineIdx === lines.length - 1)
        ctx.fillStyle = isAccented ? style.accentColor : style.textColor
        const token = wIdx < lineWords.length - 1 ? `${word} ` : word
        ctx.fillText(token, cursorX, y)
        cursorX += ctx.measureText(token).width
      })
      ctx.restore()
    })
  }

  try {
    return canvas.toDataURL('image/jpeg', 0.91)
  } catch {
    return null
  }
}

export function PackagingLabPanel({
  projectId,
  projectTitle = '',
  episodeSynopsis = '',
  openingHookScript = '',
  language = 'en',
  hostPortraitCandidates = [],
  studioLocationCandidates = [],
  initialTitle = '',
  initialThumbnailUrl = '',
  onSaveToYoutubeBundle,
}: PackagingLabPanelProps) {
  const brandKit = useMemo(() => loadLocalBrandKit(), [])

  const [hostPhotoUrl, setHostPhotoUrl] = useState<string>(
    brandKit.primaryHostPhotoUrl || hostPortraitCandidates[0]?.imageUrl || ''
  )
  const [studioRefUrl, setStudioRefUrl] = useState<string>(
    brandKit.defaultStudioLocationUrl || studioLocationCandidates[0]?.imageUrl || ''
  )
  const [episodeConcept, setEpisodeConcept] = useState<string>(
    episodeSynopsis || projectTitle || ''
  )
  const [visualPropHint, setVisualPropHint] = useState<string>('')
  const [plates, setPlates] = useState<PackagingPlateOption[]>(() =>
    initialThumbnailUrl
      ? [
          {
            archetype: 'documentary_authority',
            label: 'Current Thumbnail Base',
            referenceStyle: 'Existing',
            recommendedPlacement: 'left',
            imageUrl: initialThumbnailUrl,
          },
        ]
      : []
  )
  const [activePhotoUrl, setActivePhotoUrl] = useState<string>(
    initialThumbnailUrl || brandKit.primaryHostPhotoUrl || hostPortraitCandidates[0]?.imageUrl || ''
  )

  // Layer 2: Crisp Vector Typography controls
  const [videoTitle, setVideoTitle] = useState<string>(initialTitle || projectTitle || '')
  const [headline, setHeadline] = useState<string>('')
  const [accentWord, setAccentWord] = useState<string>('')
  const [eyebrowBadge, setEyebrowBadge] = useState<string>(brandKit.channelName || '')
  const [typoStyle, setTypoStyle] = useState<PackagingTypographyStyleId>(
    brandKit.packagingTypographyStyle || 'mkbhd_clean'
  )
  const [placement, setPlacement] = useState<PackagingTextPlacement>('left')
  const [scrimStrength, setScrimStrength] = useState<number>(0.72)
  const [vignetteStrength, setVignetteStrength] = useState<number>(0.34)
  const [feedDarkMode, setFeedDarkMode] = useState<boolean>(true)

  // Async states
  const [uploadingHost, setUploadingHost] = useState(false)
  const [generatingPlates, setGeneratingPlates] = useState(false)
  const [auditing, setAuditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [auditResult, setAuditResult] = useState<PackagingAuditResult | null>(null)
  const [composedPreviewDataUrl, setComposedPreviewDataUrl] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const hostInputRef = useRef<HTMLInputElement | null>(null)

  const heuristics = useMemo(
    () =>
      evaluatePackagingHeuristics({
        videoTitle,
        thumbnailHeadline: headline,
        placement,
        hasRealHostPhoto: Boolean(hostPhotoUrl),
      }),
    [videoTitle, headline, placement, hostPhotoUrl]
  )

  // Re-composite the 1280×720 vector typography thumbnail whenever any control changes!
  useEffect(() => {
    let cancelled = false
    const canvas = canvasRef.current
    if (!canvas) return
    void renderEditorialThumbnailCanvas({
      canvas,
      photoUrl: activePhotoUrl,
      headline,
      accentWord,
      styleId: typoStyle,
      placement,
      scrimStrength,
      vignetteStrength,
      channelBadge: eyebrowBadge,
    }).then((dataUrl) => {
      if (!cancelled && dataUrl) {
        setComposedPreviewDataUrl(dataUrl)
      }
    })
    return () => {
      cancelled = true
    }
  }, [
    activePhotoUrl,
    headline,
    accentWord,
    typoStyle,
    placement,
    scrimStrength,
    vignetteStrength,
    eyebrowBadge,
  ])

  const handleUploadRealHost = async (file: File) => {
    setUploadingHost(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('projectId', projectId || 'default')
      const res = await fetch('/api/upload/image', { method: 'POST', body: fd })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.imageUrl) throw new Error(data?.error || 'Upload failed')
      setHostPhotoUrl(data.imageUrl)
      if (!activePhotoUrl) setActivePhotoUrl(data.imageUrl)
      const kit = loadLocalBrandKit()
      saveLocalBrandKit({ ...kit, primaryHostPhotoUrl: data.imageUrl })
      toast.success('Real 2K Host Photo locked for anti-slop editorial photography')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Host photo upload failed')
    } finally {
      setUploadingHost(false)
    }
  }

  const handleGenerateEditorialPlates = async (archetypes?: PackagingArchetypeId[]) => {
    setGeneratingPlates(true)
    try {
      const res = await fetch('/api/creator/packaging/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          hostPhotoUrl: hostPhotoUrl || undefined,
          studioReferenceUrl: studioRefUrl || undefined,
          episodeConcept,
          visualPropHint: visualPropHint || undefined,
          archetypes: archetypes || [
            'documentary_authority',
            'editorial_contrast',
            'intimate_cinema',
          ],
          language,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !Array.isArray(data?.plates)) {
        throw new Error(data?.error || data?.message || 'Editorial photo generation failed')
      }
      const nextPlates: PackagingPlateOption[] = data.plates
      setPlates(nextPlates)
      if (nextPlates[0]) {
        setActivePhotoUrl(nextPlates[0].imageUrl)
        setPlacement(nextPlates[0].recommendedPlacement)
      }
      toast.success(
        `Generated ${nextPlates.length} text-free 2K editorial photograph(s) — zero AI text artifacts!`
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate editorial photos')
    } finally {
      setGeneratingPlates(false)
    }
  }

  const handleRunCtrAudit = async () => {
    if (!videoTitle.trim()) {
      toast.error('Enter a Video Title first')
      return
    }
    setAuditing(true)
    try {
      const res = await fetch('/api/creator/packaging/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          videoTitle,
          thumbnailHeadline: headline,
          openingHookScript,
          thumbnailImageDataUrl: composedPreviewDataUrl || undefined,
          thumbnailImageUrl: !composedPreviewDataUrl ? activePhotoUrl : undefined,
          language,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.audit) {
        throw new Error(data?.error || 'CTR audit failed')
      }
      setAuditResult(data.audit)
      toast.success(`CTR Audit complete (${data.audit.overallCtrScore}/100)`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'CTR audit failed')
    } finally {
      setAuditing(false)
    }
  }

  const handleSaveThumbnailToYoutube = useCallback(async () => {
    const canvas = canvasRef.current
    if (!canvas) return
    setSaving(true)
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.91)
      )
      if (!blob) throw new Error('Could not export composited thumbnail')
      const file = new File([blob], `editorial-thumbnail-${language}-${Date.now()}.jpg`, {
        type: 'image/jpeg',
      })
      const fd = new FormData()
      fd.append('file', file)
      fd.append('projectId', projectId || 'default')
      const upRes = await fetch('/api/upload/image', { method: 'POST', body: fd })
      const upData = await upRes.json().catch(() => ({}))
      if (!upRes.ok || !upData?.imageUrl) {
        throw new Error(upData?.error || 'Thumbnail upload failed')
      }
      await onSaveToYoutubeBundle({
        language,
        title: videoTitle.trim() || projectTitle || 'Untitled Episode',
        thumbnailUrl: upData.imageUrl,
        thumbnailHeadline: headline.trim(),
        basePhotoUrl: activePhotoUrl,
      })
      toast.success('Crisp 1280×720 Editorial Thumbnail & Title saved to YouTube Package!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save thumbnail')
    } finally {
      setSaving(false)
    }
  }, [language, projectId, videoTitle, projectTitle, headline, activePhotoUrl, onSaveToYoutubeBundle])

  const handleDownloadJpeg = () => {
    if (!composedPreviewDataUrl) return
    const a = document.createElement('a')
    a.href = composedPreviewDataUrl
    a.download = `${(videoTitle || 'thumbnail').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.jpg`
    a.click()
  }

  return (
    <div className="space-y-4">
      {/* Anti-Slop Philosophy Banner */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-amber-100">
          <strong className="text-amber-300">Pro Editorial Packaging Lab (Zero Cartoon AI Slop):</strong>{' '}
          Photography and typography are strictly separated — Nano Banana 3 shoots real-camera 2K photographs anchored on your real face with <em>zero AI text</em>, then razor-sharp vector typography layers cleanly on top.
        </div>
        <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
          Live Packaging Score: {heuristics.score}/100
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* LEFT: Live 1280×720 Canvas + Real YouTube Mobile/Desktop Feed Simulator */}
        <div className="xl:col-span-7 space-y-3">
          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950 shadow-2xl">
            <canvas
              ref={canvasRef}
              className="aspect-video w-full block"
            />
            {/* YouTube bottom-right duration pill overlay preview (never exported into JPEG) */}
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded bg-black/85 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
              12:42
            </span>
            {generatingPlates && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 backdrop-blur-sm">
                <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
                <p className="text-xs font-medium text-white">
                  Shooting 2K editorial photographs anchored on your real host photo…
                </p>
              </div>
            )}
          </div>

          {/* Generated 3-Archetype Editorial Photo Strip */}
          {plates.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {plates.map((plate, i) => {
                const selected = activePhotoUrl === plate.imageUrl
                return (
                  <button
                    key={`${plate.archetype}-${i}`}
                    type="button"
                    onClick={() => {
                      setActivePhotoUrl(plate.imageUrl)
                      setPlacement(plate.recommendedPlacement)
                    }}
                    className={cn(
                      'overflow-hidden rounded-lg border text-left transition',
                      selected
                        ? 'border-amber-400 ring-1 ring-amber-400/60 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                    )}
                  >
                    <img
                      src={plate.imageUrl}
                      alt={plate.label}
                      className="aspect-video w-full object-cover"
                    />
                    <div className="px-2 py-1">
                      <div className="text-[11px] font-semibold text-white truncate">
                        {plate.label}
                      </div>
                      <div className="text-[9px] text-slate-400 truncate">
                        {plate.referenceStyle}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {/* Real YouTube Mobile & Desktop Feed Simulator */}
          <div
            className={cn(
              'rounded-xl border p-3 space-y-2.5 transition',
              feedDarkMode
                ? 'border-slate-800 bg-[#0F0F0F] text-white'
                : 'border-slate-300 bg-white text-slate-900'
            )}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                <Eye className="h-3.5 w-3.5 text-rose-500" />
                Real YouTube Feed Glance Test (0.5s Mobile + Desktop Legibility)
              </span>
              <button
                type="button"
                onClick={() => setFeedDarkMode((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700/50 px-2 py-0.5 text-[10px]"
              >
                {feedDarkMode ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
                {feedDarkMode ? 'Light Feed' : 'Dark Feed'}
              </button>
            </div>
            <div className="flex flex-wrap items-start gap-4">
              {/* Desktop Home Card (320px) */}
              <div className="w-[260px] space-y-1.5">
                <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-800">
                  {composedPreviewDataUrl && (
                    <img
                      src={composedPreviewDataUrl}
                      alt="Desktop YouTube feed preview"
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/85 px-1 py-0.5 text-[10px] font-semibold text-white">
                    12:42
                  </span>
                </div>
                <div className="text-xs font-semibold leading-snug line-clamp-2">
                  {videoTitle || 'Your High-CTR Episode Title Here'}
                </div>
                <div className={cn('text-[10px]', feedDarkMode ? 'text-slate-400' : 'text-slate-600')}>
                  {eyebrowBadge || 'Your Channel'} · 142K views · 3 hours ago
                </div>
              </div>

              {/* Mobile Sidebar / Up-Next Glance Card (168px!) */}
              <div className="flex gap-2 max-w-[300px]">
                <div className="relative w-[148px] shrink-0 aspect-video overflow-hidden rounded-md bg-slate-800">
                  {composedPreviewDataUrl && (
                    <img
                      src={composedPreviewDataUrl}
                      alt="Mobile glance preview"
                      className="h-full w-full object-cover"
                    />
                  )}
                  <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1 text-[9px] font-semibold text-white">
                    12:42
                  </span>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[11px] font-semibold leading-tight line-clamp-2">
                    {videoTitle || 'Your High-CTR Episode Title Here'}
                  </div>
                  <div className={cn('text-[10px]', feedDarkMode ? 'text-slate-400' : 'text-slate-600')}>
                    {eyebrowBadge || 'Your Channel'}
                  </div>
                  <div className={cn('text-[9px]', feedDarkMode ? 'text-slate-500' : 'text-slate-500')}>
                    Mobile Glance Size (148px)
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Warnings */}
          {heuristics.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 space-y-1">
              {heuristics.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-1.5 text-[11px] text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Step A (2K Editorial Photo) + Step B (Vector Typography) + Step C (Gemini CTR Audit) */}
        <div className="xl:col-span-5 space-y-3">
          {/* Layer 1: Real Host Editorial Photography */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                <Camera className="h-4 w-4 text-amber-400" />
                Layer 1: Authentic 2K Editorial Photograph (Zero AI Text)
              </span>
              <input
                ref={hostInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void handleUploadRealHost(f)
                  e.target.value = ''
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadingHost}
                onClick={() => hostInputRef.current?.click()}
                className="h-7 border-slate-700 text-[11px]"
              >
                {uploadingHost ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="mr-1 h-3 w-3" />
                )}
                Upload Host Photo
              </Button>
            </div>

            {hostPortraitCandidates.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {hostPortraitCandidates.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setHostPhotoUrl(c.imageUrl)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px]',
                      hostPhotoUrl === c.imageUrl
                        ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    )}
                  >
                    <img src={c.imageUrl} alt={c.name} className="h-4 w-4 rounded-full object-cover" />
                    {c.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={episodeConcept}
                onChange={(e) => setEpisodeConcept(e.target.value)}
                placeholder="Atmosphere / story mood..."
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              />
              <input
                type="text"
                value={visualPropHint}
                onChange={(e) => setVisualPropHint(e.target.value)}
                placeholder="Subtle real prop (e.g., studio mic, cinema lens)..."
                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>

            {studioLocationCandidates.length > 0 && (
              <select
                value={studioRefUrl}
                onChange={(e) => setStudioRefUrl(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="">Studio Backdrop: Natural Clean Dark Studio</option>
                {studioLocationCandidates.map((loc, idx) => (
                  <option key={idx} value={loc.imageUrl}>
                    Continuity Set: {loc.name}
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                disabled={generatingPlates}
                onClick={() => void handleGenerateEditorialPlates()}
                className="h-8 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
              >
                {generatingPlates ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                )}
                Shoot 3 Editorial Archetypes (2K · 45 cr)
              </Button>
              {hostPhotoUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActivePhotoUrl(hostPhotoUrl)}
                  className="h-8 border-slate-700 text-xs text-slate-200"
                >
                  Use Raw Real Photo (0 cr)
                </Button>
              )}
            </div>
          </div>

          {/* Layer 2: Razor-Sharp Vector Typography */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Type className="h-4 w-4 text-cyan-400" />
              Layer 2: Crisp Vector Typography &amp; Title Pairing
            </div>

            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-slate-400">
                YouTube Video Title ({videoTitle.length}/60 ideal)
              </label>
              <input
                type="text"
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="e.g., Why 1 Real Photo Beats a $3,000 Studio Camera"
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wider text-slate-400">
                  Thumbnail Text (0–4 words max)
                </label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="e.g., ZERO RETAKES"
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] uppercase tracking-wider text-slate-400">
                  Accent Word / Eyebrow
                </label>
                <input
                  type="text"
                  value={accentWord}
                  onChange={(e) => setAccentWord(e.target.value)}
                  placeholder="Highlight word (e.g., ZERO)"
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={typoStyle}
                onChange={(e) => setTypoStyle(e.target.value as PackagingTypographyStyleId)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
              >
                {Object.values(PACKAGING_TYPOGRAPHY_STYLES).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={placement}
                onChange={(e) => setPlacement(e.target.value as PackagingTextPlacement)}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="left">Text Left (Subject Right)</option>
                <option value="right">Text Right (Subject Left)</option>
                <option value="bottom_left">Bottom-Left Editorial</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-400">
              <label className="space-y-1">
                <span>Contrast Scrim ({Math.round(scrimStrength * 100)}%)</span>
                <input
                  type="range"
                  min={0.2}
                  max={0.92}
                  step={0.04}
                  value={scrimStrength}
                  onChange={(e) => setScrimStrength(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>
              <label className="space-y-1">
                <span>Cinema Vignette ({Math.round(vignetteStrength * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.04}
                  value={vignetteStrength}
                  onChange={(e) => setVignetteStrength(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>
            </div>
          </div>

          {/* Layer 3: Gemini Vision CTR & First-15s Hook Audit */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={auditing}
                onClick={() => void handleRunCtrAudit()}
                className="h-8 border-indigo-500/45 bg-indigo-500/15 text-indigo-200 text-xs"
              >
                {auditing ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="mr-1.5 h-3.5 w-3.5" />
                )}
                Audit CTR &amp; Generate 4 Title Pairs
              </Button>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!composedPreviewDataUrl}
                  onClick={handleDownloadJpeg}
                  className="h-8 border-slate-700 text-xs"
                >
                  <Download className="mr-1 h-3.5 w-3.5" />
                  JPEG
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={saving || !composedPreviewDataUrl}
                  onClick={() => void handleSaveThumbnailToYoutube()}
                  className="h-8 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                >
                  {saving ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                  )}
                  Save to YouTube
                </Button>
              </div>
            </div>

            {auditResult && (
              <div className="space-y-2 pt-1 border-t border-slate-800 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Vision CTR Audit: <span className="text-emerald-300">{auditResult.overallCtrScore}/100</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Anti-Slop: {auditResult.scores?.authenticityAntiSlop ?? '-'} · Legibility:{' '}
                    {auditResult.scores?.mobileLegibility ?? '-'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">{auditResult.verdict}</p>
                {Array.isArray(auditResult.titleVariants) && auditResult.titleVariants.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-indigo-300 font-semibold">
                      Click to Apply Pro Title + Non-Redundant Thumbnail Text
                    </div>
                    {auditResult.titleVariants.map((v, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setVideoTitle(v.title)
                          setHeadline(v.thumbnailText)
                        }}
                        className="w-full rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-left hover:border-indigo-400/50 transition"
                      >
                        <div className="text-[11px] font-semibold text-white">{v.title}</div>
                        <div className="flex items-center justify-between text-[10px] mt-0.5">
                          <span className="text-amber-300 font-medium">
                            Thumb: &ldquo;{v.thumbnailText}&rdquo;
                          </span>
                          <span className="text-slate-400">{v.angle}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

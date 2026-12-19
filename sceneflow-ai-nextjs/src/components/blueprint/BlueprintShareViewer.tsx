'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Download, Film, Loader2, Lock, Sparkles, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { BlueprintReviewSection } from './BlueprintReviewSection'
import { BlueprintStoryboardPlayer } from './BlueprintStoryboardPlayer'
import {
  matchPublishedAudioLanguage,
  normalizeAudioLanguageCodes,
  resolveBeatAudioForLanguage,
} from '@/lib/blueprint/storyboardPlayerHelpers'
import { getBlueprintShareFieldCopy } from '@/lib/blueprint/blueprintShareFieldCopy'
import { useShareBlueprintTranslation } from '@/lib/blueprint/useShareBlueprintTranslation'
import { formatStoryboardCopy, getStoryboardPlayerCopy } from '@/lib/blueprint/storyboardPlayerCopy'
import type { BlueprintSectionAudioPlayerStatus } from './BlueprintSectionAudioPlayer'
import { BlueprintCollabChat } from './BlueprintCollabChat'
import { Button } from '@/components/ui/Button'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { getLocaleDirection } from '@/i18n/locale'
import { cn } from '@/lib/utils'
import type { BlueprintFixSection } from '@/lib/types/audienceResonance'
import type {
  BlueprintBeatAudioByLanguage,
  BlueprintBeatTranslationsByLanguage,
  BlueprintClientClarificationDraft,
  BlueprintContinuityReferencePhoto,
  BlueprintFeedbackSection,
  BlueprintFeedbackSections,
  BlueprintSectionAudioMap,
  BlueprintSectionAudioStatus,
  BlueprintSectionTranslationsByLanguage,
  BlueprintShareAccessRole,
  BlueprintShareSettings,
  BlueprintStoryboardMp4Entry,
} from '@/lib/blueprint/shareTypes'
import {
  countSectionsWithUrl,
  isSameShareAudioLanguage,
  sanitizeResonanceAudioEntryForLanguage,
  sanitizeSectionAudioMapForLanguage,
} from '@/lib/blueprint/shareAudioPayload'
import { BLUEPRINT_REVIEW_SECTION_THEME } from '@/lib/blueprint/blueprintReviewTheme'
import { BlueprintShareLanguageControls } from './BlueprintShareLanguageControls'
import { BlueprintReviewHero } from './BlueprintReviewHero'
import { resolveBlueprintHeroImageUrl } from '@/lib/blueprint/resolveBlueprintHeroImage'
import { SceneFlowStudioBrand } from '@/components/layout/SceneFlowStudioBrand'
import {
  countRatedSections,
  hasAnyFeedback,
  loadFeedbackDraft,
  saveFeedbackDraft,
  type ShareFeedbackDraft,
} from '@/lib/blueprint/feedbackChips'
import { useContentTranslation } from '@/i18n/content/useContentTranslation'
import {
  applyTreatmentVariantTranslations,
  buildTreatmentVariantDisplayFields,
} from '@/i18n/content/buildBlueprintDisplayFields'
import { EMPTY_ENTITY_I18N, readContentEntityI18n } from '@/i18n/content/entityI18n'
import { fromTtsLanguageCode } from '@/i18n/languageCodeBridge'
import {
  isBlueprintFeedbackAllowed,
  isBlueprintRoundLimitReached,
} from '@/lib/blueprint/shareSettings'
import {
  formatPortalCopy,
  getPortalLocaleLabel,
  getSpeechLangForPortalLocale,
  resolveClientPortalLocale,
  type ClientPortalStrings,
} from '@/lib/intake/clientPortalCopy'
import type { SharedBlueprintARSnapshot } from '@/lib/blueprint/sanitizeShareAR'
import { BlueprintShareResonancePanel } from './BlueprintShareResonancePanel'
import { ClientAutoRevisePanel } from './ClientAutoRevisePanel'
import { PipelinePlaceholderStage } from '@/components/landing/PipelinePlaceholderStage'
import { isPipelinePlaceholderToken } from '@/config/landing/productionPipelineDemo'
import type { BlueprintSectionAudioEntry } from '@/lib/blueprint/shareTypes'

const PARTICIPANT_KEY = (token: string) => `sf_collab_participant_${token}`
const SHARE_LANG_KEY = (token: string) => `sf_share_lang_${token}`

/** ~4 minutes at 8s intervals — stale links created before auto-gen fix. */
const MAX_AUDIO_POLLS = 30

function resolveSectionAudioPlayerStatus(
  sectionId: BlueprintFixSection,
  sectionAudio: BlueprintSectionAudioMap,
  audioStatus: BlueprintSectionAudioStatus | undefined,
  allowTts: boolean,
  audioPollStale: boolean,
  audioStartedAt?: string
): BlueprintSectionAudioPlayerStatus {
  if (!allowTts) return 'unavailable'
  if (sectionAudio[sectionId]?.url) return 'ready'
  if (audioStatus === 'pending' && audioStartedAt && !audioPollStale) {
    return 'preparing'
  }
  return 'unavailable'
}

/** Resolve a language-keyed map cleanly across BCP-47 variants (e.g. `en-US` → `en`, `zh-CN` → `zh`). */
function pickLangEntry<T>(
  map: Record<string, T> | undefined | null,
  lang: string,
  portalLoc?: string
): T | undefined {
  if (!map) return undefined
  if (map[lang] !== undefined) return map[lang]
  const norm = normalizeAudioLanguageCodes([lang])[0]
  if (norm && map[norm] !== undefined) return map[norm]
  if (portalLoc && map[portalLoc] !== undefined) return map[portalLoc]
  const lower = lang.trim().toLowerCase()
  const ciKey = Object.keys(map).find(
    (k) => k.toLowerCase() === lower || (norm && normalizeAudioLanguageCodes([k])[0] === norm)
  )
  return ciKey ? map[ciKey] : undefined
}

const SECTION_NAV: { id: BlueprintFixSection; labelKey: keyof ClientPortalStrings }[] = [
  { id: 'core', labelKey: 'sectionCoreLabel' },
  { id: 'story', labelKey: 'sectionStoryLabel' },
  { id: 'characters', labelKey: 'sectionCharactersLabel' },
  { id: 'beats', labelKey: 'sectionBeatsLabel' },
  { id: 'tone', labelKey: 'sectionToneLabel' },
]

type Props = { token: string }

export function BlueprintShareViewer({ token }: Props) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [treatment, setTreatment] = useState<Record<string, unknown> | null>(null)
  const [heroImageUrl, setHeroImageUrl] = useState<string | undefined>()
  const [ownerName, setOwnerName] = useState('Owner')
  const [allowTts, setAllowTts] = useState(true)
  const [allowFeedback, setAllowFeedback] = useState(true)
  const [arSnapshot, setArSnapshot] = useState<SharedBlueprintARSnapshot | null>(null)
  const [resonanceAudioByLanguage, setResonanceAudioByLanguage] = useState<
    Record<string, BlueprintSectionAudioEntry>
  >({})
  const [resonanceTranslations, setResonanceTranslations] = useState<Record<string, string>>({})
  const [sectionAudioByLanguage, setSectionAudioByLanguage] = useState<
    Record<string, BlueprintSectionAudioMap>
  >({})
  const [sectionTranslations, setSectionTranslations] =
    useState<BlueprintSectionTranslationsByLanguage>({})
  const [beatAudioByLanguage, setBeatAudioByLanguage] =
    useState<BlueprintBeatAudioByLanguage>({})
  const [beatTranslations, setBeatTranslations] =
    useState<BlueprintBeatTranslationsByLanguage>({})
  const [reviewLanguage, setReviewLanguage] = useState('en')
  const [audioStatus, setAudioStatus] = useState<BlueprintSectionAudioStatus | undefined>()
  const [audioStartedAt, setAudioStartedAt] = useState<string | undefined>()
  const [chapterMusicUrl, setChapterMusicUrl] = useState<string | undefined>()
  const [chapterMusicMood, setChapterMusicMood] = useState<string | undefined>()
  const [storyboardPlayerOpen, setStoryboardPlayerOpen] = useState(false)
  const [storyboardStartIdx, setStoryboardStartIdx] = useState(0)

  const [regName, setRegName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regLoading, setRegLoading] = useState(false)
  const [participantId, setParticipantId] = useState<string | null>(null)
  const [reviewerName, setReviewerName] = useState('')
  const [activeTab, setActiveTab] = useState<'review' | 'chat'>('review')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    core: true,
    story: false,
    characters: false,
    beats: false,
    tone: false,
  })

  const [draft, setDraft] = useState<ShareFeedbackDraft>({ sections: {} })
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [shareSettings, setShareSettings] = useState<BlueprintShareSettings | null>(null)
  const [accessRole, setAccessRole] = useState<BlueprintShareAccessRole>('standard')
  const [guestShareUrl, setGuestShareUrl] = useState<string | null>(null)
  const [pendingClarification, setPendingClarification] =
    useState<BlueprintClientClarificationDraft | null>(null)
  const [approvingBlueprint, setApprovingBlueprint] = useState(false)
  const [unlockingExpress, setUnlockingExpress] = useState(false)
  const [continuityReferencePhotos, setContinuityReferencePhotos] = useState<
    BlueprintContinuityReferencePhoto[]
  >([])
  const [storyboardMp4ByLanguage, setStoryboardMp4ByLanguage] = useState<
    Record<string, BlueprintStoryboardMp4Entry>
  >({})
  const [requestingMp4, setRequestingMp4] = useState(false)
  const [audioPollStale, setAudioPollStale] = useState(false)
  const audioPollCountRef = useRef(0)
  const languageInitializedRef = useRef(false)

  const loadShare = useCallback(async (opts?: { preserveLanguage?: boolean }) => {
    const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}`, { cache: 'no-store' })
    const data = await res.json()
    if (!data.success) {
      setError(data.error || 'Link not found')
      return false
    }
    setAccessRole((data.accessRole as BlueprintShareAccessRole) || 'standard')
    setGuestShareUrl(typeof data.guestShareUrl === 'string' ? data.guestShareUrl : null)
    setTreatment(data.payload?.treatment || null)
    setHeroImageUrl(
      resolveBlueprintHeroImageUrl(data.payload) ??
        resolveBlueprintHeroImageUrl(
          (data.payload?.treatment as Record<string, unknown> | undefined) ?? null
        )
    )
    setOwnerName(data.payload?.ownerDisplayName || 'Owner')
    setShareSettings(data.payload?.shareSettings || null)
    setContinuityReferencePhotos(
      Array.isArray(data.payload?.continuityReferencePhotos)
        ? data.payload.continuityReferencePhotos
        : []
    )
    setStoryboardMp4ByLanguage(
      data.payload?.storyboardMp4ByLanguage && typeof data.payload.storyboardMp4ByLanguage === 'object'
        ? data.payload.storyboardMp4ByLanguage
        : {}
    )
    setPendingClarification(data.payload?.pendingClientClarification || null)
    setAllowTts(data.payload?.shareSettings?.allowTts !== false)
    setAllowFeedback(isBlueprintFeedbackAllowed(data.payload?.shareSettings))
    setArSnapshot(data.payload?.blueprintAudienceResonance ?? null)
    const rawResonanceByLang = (data.payload?.resonanceAudioByLanguage || {}) as Record<
      string,
      BlueprintSectionAudioEntry
    >
    const cleanResonanceByLang: Record<string, BlueprintSectionAudioEntry> = {}
    for (const [code, entry] of Object.entries(rawResonanceByLang)) {
      const clean = sanitizeResonanceAudioEntryForLanguage(entry, code)
      if (clean) cleanResonanceByLang[code] = clean
    }
    setResonanceAudioByLanguage(cleanResonanceByLang)
    setResonanceTranslations(data.payload?.resonanceTranslations || {})
    const rawLang = data.payload?.sectionAudioLanguage || 'en'
    const lang = rawLang.toLowerCase().startsWith('zh') ? 'zh' : rawLang
    const rawByLang = (data.payload?.sectionAudioByLanguage || {}) as Record<
      string,
      BlueprintSectionAudioMap
    >
    const byLang: Record<string, BlueprintSectionAudioMap> = {}
    for (const [code, map] of Object.entries(rawByLang)) {
      const clean = sanitizeSectionAudioMapForLanguage(map, code)
      if (Object.keys(clean).length > 0) {
        byLang[code] = clean
      }
    }
    const beatByLang = (data.payload?.beatAudioByLanguage || {}) as BlueprintBeatAudioByLanguage

    // Collect every language that actually has valid generated audio (beats first, then sections, then resonance)
    const generatedAudioLangs: string[] = []
    const pushAudioLang = (code: string) => {
      if (!generatedAudioLangs.some((existing) => isSameShareAudioLanguage(existing, code))) {
        generatedAudioLangs.push(code)
      }
    }
    for (const code of Object.keys(beatByLang)) {
      if (resolveBeatAudioForLanguage(beatByLang, code).beatAudioMap) {
        pushAudioLang(code)
      }
    }
    for (const [code, secMap] of Object.entries(byLang)) {
      if (countSectionsWithUrl(secMap) > 0) {
        pushAudioLang(code)
      }
    }
    for (const code of Object.keys(cleanResonanceByLang)) {
      pushAudioLang(code)
    }

    const langHasGeneratedAudio = (code: string | null | undefined): boolean => {
      if (!code) return false
      const secMap = pickLangEntry(byLang, code)
      if (secMap && countSectionsWithUrl(secMap) > 0) return true
      if (resolveBeatAudioForLanguage(beatByLang, code).beatAudioMap) return true
      return Boolean(pickLangEntry(cleanResonanceByLang, code)?.url)
    }

    let resolvedInitialLang = lang
    if (!opts?.preserveLanguage) {
      if (typeof window !== 'undefined') {
        const urlLang = new URLSearchParams(window.location.search).get('lang')?.trim()
        const normalizedUrlLang = urlLang
          ? urlLang.toLowerCase().startsWith('zh')
            ? 'zh'
            : urlLang
          : null
        const stored = localStorage.getItem(SHARE_LANG_KEY(token))
        const defaultPublished = langHasGeneratedAudio(lang)
          ? lang
          : generatedAudioLangs[0] || lang

        if (normalizedUrlLang) {
          resolvedInitialLang = matchPublishedAudioLanguage(normalizedUrlLang, generatedAudioLangs)
        } else if (stored && (langHasGeneratedAudio(stored) || generatedAudioLangs.length === 0)) {
          resolvedInitialLang = matchPublishedAudioLanguage(stored, generatedAudioLangs)
        } else {
          resolvedInitialLang = defaultPublished
        }
      } else {
        resolvedInitialLang = langHasGeneratedAudio(lang) ? lang : generatedAudioLangs[0] || lang
      }
      languageInitializedRef.current = true
      setReviewLanguage(resolvedInitialLang)
    }

    setSectionAudioByLanguage(byLang)
    setSectionTranslations(data.payload?.sectionTranslations || {})
    setBeatAudioByLanguage(beatByLang)
    setBeatTranslations(data.payload?.beatTranslations || {})
    setAudioStatus(data.payload?.sectionAudioStatus)
    setAudioStartedAt(data.payload?.sectionAudioStartedAt)
    setChapterMusicUrl(
      typeof data.payload?.chapterMusicUrl === 'string' && data.payload.chapterMusicUrl.trim()
        ? data.payload.chapterMusicUrl
        : undefined
    )
    setChapterMusicMood(
      typeof data.payload?.chapterMusicMood === 'string' && data.payload.chapterMusicMood.trim()
        ? data.payload.chapterMusicMood
        : undefined
    )
    const incomingBeats = Array.isArray(data.payload?.treatment?.beats)
      ? data.payload.treatment.beats
      : []
    const hasIllustratedBeats = incomingBeats.some((b: any) =>
      Boolean(b?.imageUrl || b?.storyboardStillUrl || b?.stillUrl)
    )
    if (!opts?.preserveLanguage && (data.payload?.shareSettings?.clientMode || hasIllustratedBeats)) {
      setExpanded((prev) => ({ ...prev, beats: true, characters: true }))
    }
    return true
  }, [token])

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(PARTICIPANT_KEY(token)) : null
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        if (parsed.participantId) {
          setParticipantId(parsed.participantId)
          setReviewerName(parsed.name || '')
        }
      } catch {}
    }
  }, [token])

  const placeholder = isPipelinePlaceholderToken(token)

  useEffect(() => {
    if (placeholder) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      try {
        const ok = await loadShare()
        if (!cancelled && !ok) setError('Blueprint not available')
      } catch {
        if (!cancelled) setError('Failed to load blueprint')
      }
      if (!cancelled) setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [loadShare, placeholder])

  useEffect(() => {
    if (typeof window !== 'undefined' && languageInitializedRef.current) {
      localStorage.setItem(SHARE_LANG_KEY(token), reviewLanguage)
    }
  }, [reviewLanguage, token])

  // Single source of truth: section audio is always derived strictly from reviewLanguage
  // and sanitized so audio from another language can never leak into the active view.
  const sectionAudio = useMemo(() => {
    const portalLoc = resolveClientPortalLocale(reviewLanguage)
    const rawMap = pickLangEntry(sectionAudioByLanguage, reviewLanguage, portalLoc)
    return sanitizeSectionAudioMapForLanguage(rawMap, reviewLanguage)
  }, [sectionAudioByLanguage, reviewLanguage])

  useEffect(() => {
    const shouldPoll = audioStatus === 'pending' && Boolean(audioStartedAt)
    if (!shouldPoll) {
      audioPollCountRef.current = 0
      setAudioPollStale(false)
      return
    }
    const id = setInterval(() => {
      audioPollCountRef.current += 1
      if (audioPollCountRef.current >= MAX_AUDIO_POLLS) {
        setAudioPollStale(true)
        return
      }
      void loadShare({ preserveLanguage: true })
    }, 8000)
    return () => clearInterval(id)
  }, [audioStatus, audioStartedAt, loadShare])

  // Auto-poll when async Inngest Blueprint provisioning is finishing in the background
  useEffect(() => {
    if (shareSettings?.provisioningStatus !== 'building') return
    const id = setInterval(() => {
      void loadShare({ preserveLanguage: true })
    }, 6000)
    return () => clearInterval(id)
  }, [shareSettings?.provisioningStatus, loadShare])

  // Auto-poll active Storyboard 1080p MP4 Cloud Run render for current review language
  const activeMp4LangKey = (reviewLanguage || 'en').trim().toLowerCase()
  const activeMp4Entry = storyboardMp4ByLanguage[activeMp4LangKey] || null
  useEffect(() => {
    if (!activeMp4Entry || (activeMp4Entry.status !== 'queued' && activeMp4Entry.status !== 'processing')) {
      return
    }
    let cancelled = false
    const id = setInterval(() => {
      fetch(
        `/api/blueprint/share/${encodeURIComponent(token)}/render-mp4?lang=${encodeURIComponent(activeMp4LangKey)}`,
        { cache: 'no-store' }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled || !data?.success || !data.render) return
          setStoryboardMp4ByLanguage((prev) => ({
            ...prev,
            [activeMp4LangKey]: data.render as BlueprintStoryboardMp4Entry,
          }))
          if (data.render.status === 'completed') {
            toast.success('Your 1080p Storyboard MP4 is ready to download!')
          }
        })
        .catch(() => {
          /* non-fatal poll */
        })
    }, 5000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [activeMp4Entry, activeMp4LangKey, token])

  useEffect(() => {
    if (!participantId) return
    const saved = loadFeedbackDraft(token, participantId)
    if (saved) setDraft(saved)
  }, [token, participantId])

  useEffect(() => {
    if (!participantId) return
    saveFeedbackDraft(token, participantId, draft)
  }, [draft, token, participantId])

  const handleRegister = async () => {
    if (regName.trim().length < 2) {
      toast.error('Enter your name (at least 2 characters)')
      return
    }
    setRegLoading(true)
    try {
      const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: regName.trim(), email: regEmail.trim() || undefined }),
      })
      const data = await res.json()
      if (data.success && data.participantId) {
        setParticipantId(data.participantId)
        setReviewerName(data.name || regName.trim())
        localStorage.setItem(
          PARTICIPANT_KEY(token),
          JSON.stringify({ participantId: data.participantId, name: data.name })
        )
        toast.success('You can now leave feedback and chat')
      } else {
        toast.error(data.error || 'Registration failed')
      }
    } catch {
      toast.error('Registration failed')
    } finally {
      setRegLoading(false)
    }
  }

  const updateSectionFeedback = (id: BlueprintFixSection, patch: BlueprintFeedbackSection) => {
    setDraft((prev) => ({
      ...prev,
      sections: { ...prev.sections, [id]: patch },
    }))
  }

  const handleSubmitFeedback = async () => {
    if (!participantId || !hasAnyFeedback(draft)) {
      toast.error('Rate at least one section or add a note before submitting')
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantId,
          reviewerName,
          overallScore: draft.overallScore || undefined,
          preferred: draft.preferred || undefined,
          sections: draft.sections as BlueprintFeedbackSections,
          freeformNotes: draft.freeformNotes?.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (data.success) {
        setSubmitted(true)
        toast.success('Thanks — your feedback was sent')
        if (typeof window !== 'undefined') {
          localStorage.removeItem(`sf_share_feedback_${token}_${participantId}`)
        }
      } else {
        toast.error(data.error || 'Failed to submit feedback')
      }
    } catch {
      toast.error('Failed to submit feedback')
    } finally {
      setSubmitting(false)
    }
  }

  const scrollToSection = (id: string) => {
    setExpanded((p) => ({ ...p, [id]: true }))
    document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const ratedCount = useMemo(() => countRatedSections(draft), [draft])
  const audioReadyCount = countSectionsWithUrl(sectionAudio)
  const totalAudioSections = SECTION_NAV.length
  const hasCachedAudio = audioReadyCount > 0
  const isGeneratingAudio =
    allowTts && audioStatus === 'pending' && Boolean(audioStartedAt) && !audioPollStale

  /** Languages where the Blueprint creator intentionally published narrated audio. */
  const availableAudioLanguages = useMemo(() => {
    const langs: string[] = []
    const addLang = (code: string) => {
      if (!langs.some((existing) => isSameShareAudioLanguage(existing, code))) {
        langs.push(code)
      }
    }
    for (const [langCode, map] of Object.entries(sectionAudioByLanguage)) {
      if (countSectionsWithUrl(sanitizeSectionAudioMapForLanguage(map, langCode)) > 0) {
        addLang(langCode)
      }
    }
    for (const langCode of Object.keys(beatAudioByLanguage)) {
      if (resolveBeatAudioForLanguage(beatAudioByLanguage, langCode).beatAudioMap) {
        addLang(langCode)
      }
    }
    for (const [langCode, entry] of Object.entries(resonanceAudioByLanguage)) {
      if (sanitizeResonanceAudioEntryForLanguage(entry, langCode)) {
        addLang(langCode)
      }
    }
    return langs
  }, [sectionAudioByLanguage, beatAudioByLanguage, resonanceAudioByLanguage])

  const handleReviewLanguageChange = useCallback(
    (code: string) => {
      setReviewLanguage(matchPublishedAudioLanguage(code, availableAudioLanguages))
    },
    [availableAudioLanguages]
  )

  const treatmentForMt = useMemo(() => {
    if (!treatment) return null
    if (treatment.id) return treatment
    return { ...treatment, id: 'share' }
  }, [treatment])

  const contentFields = useMemo(
    () => buildTreatmentVariantDisplayFields(treatmentForMt),
    [treatmentForMt]
  )
  const shareContentI18n = useMemo(() => {
    if (!treatment) return EMPTY_ENTITY_I18N
    return readContentEntityI18n({
      metadata: (treatment as { metadata?: Record<string, unknown> }).metadata,
    })
  }, [treatment])
  const contentTargetLocale = fromTtsLanguageCode(reviewLanguage)

  const { resolve: resolveContent } = useContentTranslation({
    fields: contentFields,
    i18n: shareContentI18n,
    enabled: Boolean(treatmentForMt),
    targetLocale: contentTargetLocale,
  })

  const localizedFromContentMt = useMemo(() => {
    if (!treatmentForMt) return null
    return applyTreatmentVariantTranslations(treatmentForMt, resolveContent) || treatmentForMt
  }, [treatmentForMt, resolveContent])

  // Public-safe translation covering anonymous share viewers, cast names/roles,
  // locations/props, chapters, format, and the full Audience Resonance snapshot.
  const { localizedVariant: localizedTreatment, localizedArSnapshot } =
    useShareBlueprintTranslation({
      variant: localizedFromContentMt,
      arSnapshot,
      targetLanguage: reviewLanguage,
    })

  const filmTitle = String(localizedTreatment?.title || treatment?.title || 'Blueprint')
  const logline = localizedTreatment?.logline
    ? String(localizedTreatment.logline)
    : treatment?.logline
      ? String(treatment.logline)
      : undefined
  const displayGenre = localizedTreatment?.genre
    ? String(localizedTreatment.genre)
    : treatment?.genre
      ? String(treatment.genre)
      : undefined
  const reviewVariant = localizedTreatment || treatment!
  const reviewBeats = Array.isArray(reviewVariant?.beats)
    ? (reviewVariant.beats as Array<Record<string, unknown>>)
    : []
  const openShareStoryboardPlayer = (startIdx = 0) => {
    const resolved = resolveBeatAudioForLanguage(
      beatAudioByLanguage,
      reviewLanguage,
      resolveClientPortalLocale(reviewLanguage)
    )
    if (!resolved.matchedLanguage && resolved.publishedBeatLanguages.length > 0) {
      setReviewLanguage(resolved.publishedBeatLanguages[0]!)
    }
    setStoryboardStartIdx(startIdx)
    setStoryboardPlayerOpen(true)
  }

  const shareFieldCopy = getBlueprintShareFieldCopy(reviewLanguage)
  const sharePlayerCopy = getStoryboardPlayerCopy(reviewLanguage)

  const audioBanner = allowTts ? (
    isGeneratingAudio ? (
      <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-purple-200">
          <Loader2 className="h-4 w-4 animate-spin text-purple-300 shrink-0" />
          <span>
            {audioReadyCount > 0
              ? `${shareFieldCopy.preparing} (${audioReadyCount}/${totalAudioSections})`
              : shareFieldCopy.narrationPreparingHint}
          </span>
        </div>
      </div>
    ) : hasCachedAudio ? (
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300/85 px-1">
        <div className="flex items-center gap-2">
          <Volume2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>{shareFieldCopy.narrationReadyHint}</span>
        </div>
        {availableAudioLanguages.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-400">{shareFieldCopy.audioLanguagesLabel}</span>
            {availableAudioLanguages.map((langCode) => {
              const active = isSameShareAudioLanguage(reviewLanguage, langCode)
              return (
                <button
                  key={langCode}
                  type="button"
                  onClick={() => handleReviewLanguageChange(langCode)}
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-[11px] font-medium uppercase transition',
                    active
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  )}
                >
                  {langCode}
                </button>
              )
            })}
          </div>
        ) : null}
      </div>
    ) : availableAudioLanguages.length > 0 ? (
      <div className="rounded-xl border border-slate-700/70 bg-slate-900/75 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-300">
          <Volume2 className="h-4 w-4 text-slate-400 shrink-0" />
          <span>
            {shareFieldCopy.narrationPublishedIn}{' '}
            <strong className="text-white">
              {availableAudioLanguages.map((c) => c.toUpperCase()).join(', ')}
            </strong>
            .
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {availableAudioLanguages.map((langCode) => (
            <button
              key={langCode}
              type="button"
              onClick={() => handleReviewLanguageChange(langCode)}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-2.5 py-1 text-xs font-medium text-purple-200 uppercase transition"
            >
              {formatStoryboardCopy(sharePlayerCopy.switchToLang, {
                lang: langCode.toUpperCase(),
              })}
            </button>
          ))}
        </div>
      </div>
    ) : null
  ) : null

  if (placeholder) {
    return <PipelinePlaceholderStage tokenOrSlug={token} />
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center text-gray-400">
        <div className="animate-pulse text-center space-y-2">
          <p>Loading blueprint…</p>
        </div>
      </div>
    )
  }

  if (error || !treatment) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
        <div className="text-center text-gray-400 max-w-md">
          <p className="text-lg text-gray-200 mb-2">Unable to open this review link</p>
          <p className="text-sm">{error || 'Blueprint not available'}</p>
        </div>
      </div>
    )
  }

  const roundLimitReached = isBlueprintRoundLimitReached(shareSettings)
  const isApproved = shareSettings?.approvalStatus === 'approved'
  const isGuestReviewer = accessRole === 'guest_reviewer'
  const brandSnapshot = shareSettings?.brandProfileSnapshot
  const portalLocale = resolveClientPortalLocale(reviewLanguage)
  const canFeedback =
    allowFeedback &&
    !!participantId &&
    !submitted &&
    (isGuestReviewer || shareSettings?.clientAutoReviseMode === true || !roundLimitReached)

  const handleApproveBlueprint = async () => {
    setApprovingBlueprint(true)
    try {
      const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewerName: reviewerName || regName || 'Client' }),
      })
      const data = await res.json()
      if (data.success) {
        setShareSettings((prev) => ({
          ...(prev || {}),
          approvalStatus: 'approved',
          ...(typeof data.continuityPortalUrl === 'string' && data.continuityPortalUrl
            ? { continuityPortalUrl: data.continuityPortalUrl }
            : {}),
        }))
        toast.success(formatPortalCopy(portalLocale, 'blueprintApproved'))
      } else {
        toast.error(data.error || 'Could not approve blueprint')
      }
    } catch {
      toast.error('Could not approve blueprint')
    } finally {
      setApprovingBlueprint(false)
    }
  }

  const handleUnlockExpressFilm = async () => {
    setUnlockingExpress(true)
    try {
      const res = await fetch('/api/showcase/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderKind: 'express_film_balance',
          blueprintToken: token,
          customerName: reviewerName || regName || shareSettings?.customerName || undefined,
          customerEmail: shareSettings?.customerEmail || undefined,
        }),
      })
      const data = await res.json()
      if (data.success && data.purchaseUrl) {
        window.location.href = data.purchaseUrl
      } else {
        toast.error(data.error || 'Could not launch Whop checkout')
        setUnlockingExpress(false)
      }
    } catch {
      toast.error('Could not launch Whop checkout')
      setUnlockingExpress(false)
    }
  }

  const isExpress4kOrder = shareSettings?.deliveryTier === 'express_cinema_4k'
  const expressBalanceUsd = shareSettings?.expressBalanceUsd ?? 120
  const expressTotalUsd = shareSettings?.expressTotalPriceUsd ?? 149
  const expressContinuityUrl = shareSettings?.continuityPortalUrl || null

  const mp4DeliveryCfg = shareSettings?.brandProfileSnapshot?.blueprintDeliveryConfig
  const mp4Policy =
    shareSettings?.storyboardMp4Policy ?? mp4DeliveryCfg?.storyboardMp4Policy ?? 'watermarked_preview'
  const mp4AddonPriceUsd = Number(
    shareSettings?.storyboardMp4AddonPriceUsd ?? mp4DeliveryCfg?.storyboardMp4AddonPriceUsd ?? 99
  )
  const mp4CheckoutUrl =
    shareSettings?.storyboardMp4CheckoutUrl ?? mp4DeliveryCfg?.storyboardMp4CheckoutUrl ?? null
  const mp4Unlocked = Boolean(shareSettings?.storyboardMp4Unlocked)
  const sampleShowcaseVideo =
    shareSettings?.sampleShowcaseVideo ||
    (shareSettings?.vertical && mp4DeliveryCfg?.sampleShowcaseVideos?.[shareSettings.vertical]) ||
    mp4DeliveryCfg?.sampleShowcaseVideos?.default ||
    null

  const handleRequestStoryboardMp4 = async (action: 'render' | 'unlock_addon' = 'render') => {
    if (requestingMp4) return
    if (action === 'unlock_addon' && mp4CheckoutUrl) {
      window.open(mp4CheckoutUrl, '_blank', 'noopener,noreferrer')
      return
    }
    setRequestingMp4(true)
    try {
      const res = await fetch(`/api/blueprint/share/${encodeURIComponent(token)}/render-mp4`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: activeMp4LangKey,
          action,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) {
        toast.error(data.error || 'Could not start Storyboard MP4 render')
        return
      }
      if (data.render) {
        setStoryboardMp4ByLanguage((prev) => ({
          ...prev,
          [activeMp4LangKey]: data.render as BlueprintStoryboardMp4Entry,
        }))
        if (data.render.status === 'completed' && data.render.downloadUrl) {
          toast.success('1080p Storyboard MP4 ready to download!')
        } else {
          toast.success('Rendering your 1080p Storyboard MP4 — download link will appear here and in your email shortly.')
        }
      }
      if (action === 'unlock_addon') {
        setShareSettings((prev) => (prev ? { ...prev, storyboardMp4Unlocked: true } : prev))
      }
    } catch {
      toast.error('Network error while starting Storyboard MP4 render')
    } finally {
      setRequestingMp4(false)
    }
  }

  return (
    <div
      dir={getLocaleDirection(portalLocale)}
      lang={portalLocale}
      className="min-h-screen bg-gradient-to-b from-gray-950 via-slate-950 to-gray-950 text-gray-100"
    >
      <header
        className="border-b border-gray-800/60 bg-gray-900/90 backdrop-blur-md sticky top-0 z-20"
        style={
          brandSnapshot?.primaryColor
            ? { borderTop: `3px solid ${brandSnapshot.primaryColor}` }
            : undefined
        }
      >
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-2 sm:py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            {brandSnapshot?.brandName ? (
              <div className="flex items-center gap-2 min-w-0">
                {brandSnapshot.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={brandSnapshot.logoUrl}
                    alt={brandSnapshot.brandName}
                    className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-cover border border-gray-700 shrink-0"
                  />
                ) : (
                  <div
                    className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg flex items-center justify-center text-white text-xs font-bold shadow-sm shrink-0"
                    style={{ backgroundColor: brandSnapshot.primaryColor || '#7c3aed' }}
                  >
                    {brandSnapshot.brandName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="leading-tight min-w-0">
                  <span className="font-semibold text-sm sm:text-base text-white block truncate">
                    {formatPortalCopy(portalLocale, 'producedBy', {
                      brand: brandSnapshot.brandName,
                    })}
                  </span>
                  {brandSnapshot.supportEmail ? (
                    <a
                      href={`mailto:${brandSnapshot.supportEmail}`}
                      className="text-[11px] text-gray-400 hover:text-gray-200 truncate block"
                    >
                      {brandSnapshot.supportEmail}
                    </a>
                  ) : null}
                </div>
              </div>
            ) : (
              <SceneFlowStudioBrand href="/" nameClassName="text-white" />
            )}

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {(() => {
                const publishedFilterCodes = normalizeAudioLanguageCodes(availableAudioLanguages)
                return (
                  <BlueprintShareLanguageControls
                    language={reviewLanguage}
                    onLanguageChange={handleReviewLanguageChange}
                    filterCodes={
                      publishedFilterCodes.length > 0 ? publishedFilterCodes : undefined
                    }
                    enableGoogleTranslate={false}
                    compact
                  />
                )
              })()}
              {!isGuestReviewer && typeof shareSettings?.maxFeedbackRounds === 'number' && (
                <span className="hidden sm:inline-flex rounded-full border border-purple-500/40 bg-purple-500/10 px-2.5 py-0.5 text-[11px] font-medium text-purple-200">
                  {formatPortalCopy(portalLocale, 'roundBadge', {
                    used: shareSettings.roundsUsed ?? 0,
                    max: shareSettings.maxFeedbackRounds,
                  })}
                </span>
              )}
              {isGuestReviewer && (
                <span className="hidden sm:inline-flex rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                  Guest Reviewer • Comment Only
                </span>
              )}
              {shareSettings?.clientMode && !isGuestReviewer && (
                <button
                  type="button"
                  disabled={isApproved || approvingBlueprint}
                  onClick={handleApproveBlueprint}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition shadow-sm',
                    isApproved
                      ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  )}
                >
                  {isApproved
                    ? formatPortalCopy(portalLocale, 'blueprintApproved')
                    : formatPortalCopy(portalLocale, 'approveBlueprint')}
                </button>
              )}
              {brandSnapshot?.brandName
                ? !brandSnapshot.hideSceneFlowBranding && (
                    <Link
                      href="/"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 hover:border-purple-500/40 px-2.5 py-1 text-[11px] font-medium text-gray-300 hover:text-white transition shrink-0"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                      Powered by SceneFlow Studio
                    </Link>
                  )
                : !brandSnapshot?.hideSceneFlowBranding && (
                    <Link
                      href="/"
                      className="hidden sm:inline-block text-xs text-purple-300/90 hover:text-purple-200 underline-offset-2 hover:underline shrink-0"
                    >
                      Learn more about SceneFlow
                    </Link>
                  )}
            </div>
          </div>
        </div>
        <nav className="max-w-4xl mx-auto px-3 sm:px-4 pb-2 pt-0.5 flex items-center gap-1.5 sm:gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="sf-review-eyebrow shrink-0 mr-1 hidden md:inline">
            {allowFeedback
              ? formatPortalCopy(portalLocale, 'blueprintReviewHeading')
              : formatPortalCopy(portalLocale, 'blueprintListenOnlyHeading')}
          </span>
          {SECTION_NAV.map((s) => {
            const t = BLUEPRINT_REVIEW_SECTION_THEME[s.id]
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => scrollToSection(s.id)}
                className={cn(
                  'shrink-0 text-xs sm:text-sm font-medium px-3 py-1.5 sm:py-1 rounded-full border transition-colors',
                  t.navIdle,
                  t.navHover
                )}
              >
                {formatPortalCopy(portalLocale, s.labelKey)}
              </button>
            )
          })}
        </nav>
      </header>

      <main className="max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-6 sm:space-y-8 pb-32">
        {roundLimitReached && !isApproved && !isGuestReviewer && !shareSettings?.clientAutoReviseMode && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-amber-200 leading-relaxed">
            {formatPortalCopy(portalLocale, 'roundLimitReached', {
              brand: brandSnapshot?.brandName || ownerName,
            })}
          </div>
        )}
        {isExpress4kOrder && !isGuestReviewer && (
          <div className="rounded-xl border border-amber-400/35 bg-gradient-to-r from-amber-500/12 via-slate-900/90 to-slate-900/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                {expressContinuityUrl
                  ? 'Express 4K Cinema Film Unlocked'
                  : 'Next Step · Same-Day Express 4K Cinema Film'}
              </p>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {expressContinuityUrl
                  ? 'Your balance is paid! Open your Continuity Library to upload real photos & add your 10-second pronunciation guide.'
                  : `Your $29 Blueprint Pass is 100% credited toward your $${expressTotalUsd} Express 4K Cinema Film. Complete the $${expressBalanceUsd} balance via Whop to unlock your Continuity Library & Same-Day 4K Master.`}
              </p>
            </div>
            {expressContinuityUrl ? (
              <a
                href={expressContinuityUrl}
                className="inline-flex items-center justify-center rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 transition shrink-0"
              >
                Open Continuity Library →
              </a>
            ) : (
              <button
                type="button"
                disabled={unlockingExpress}
                onClick={handleUnlockExpressFilm}
                className="inline-flex items-center justify-center rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 transition shrink-0 shadow-sm"
              >
                {unlockingExpress
                  ? 'Opening Whop Checkout...'
                  : `Unlock Express 4K Film ($${expressBalanceUsd}) →`}
              </button>
            )}
          </div>
        )}
        {isGuestReviewer && (
          <div className="rounded-2xl border border-cyan-500/35 bg-gradient-to-r from-cyan-950/50 via-slate-900/90 to-slate-900/90 p-4 space-y-1 shadow-lg">
            <div className="text-sm font-semibold text-cyan-200">
              Shared for Your Review &amp; Comments
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Listen to the narrated Blueprint and explore each chapter storyboard below. Any comments
              you leave are sent directly to{' '}
              <strong className="text-white">{shareSettings?.customerName || 'the project owner'}</strong>{' '}
              to review and filter before updating the Blueprint.
            </p>
          </div>
        )}
        {shareSettings?.provisioningStatus === 'building' && (
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/30 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm text-cyan-100">
            <Loader2 className="h-4 w-4 animate-spin text-cyan-300 shrink-0" />
            <span>
              Your illustrated chapter storyboards, voiceover narration, and Audience Resonance score are finishing in the background — this page will refresh automatically.
            </span>
          </div>
        )}
        {shareSettings?.clientAutoReviseMode && !isGuestReviewer && !isApproved && (
          <ClientAutoRevisePanel
            token={token}
            locale={portalLocale}
            shareSettings={shareSettings}
            treatment={treatment}
            continuityReferencePhotos={continuityReferencePhotos}
            initialClarification={pendingClarification}
            arSnapshot={arSnapshot}
            guestShareUrl={guestShareUrl}
            isRealEstateTour={
              Boolean((treatment as Record<string, unknown>)?.isRealEstateTour) ||
              (treatment as Record<string, unknown>)?.contentIntent === 'real_estate' ||
              /real\s*estate|property\s*tour|property\s*showcase/i.test(String(displayGenre || ''))
            }
            onBlueprintUpdated={loadShare}
          />
        )}
        {shareSettings?.clientMode && isApproved && (
          <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-r from-emerald-950/60 via-slate-900/90 to-slate-900/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-emerald-200">
                {formatPortalCopy(portalLocale, 'blueprintApproved')}
              </div>
              <p className="text-xs text-gray-300 leading-relaxed">
                {expressContinuityUrl
                  ? 'Next step: Open your Continuity Portal to upload real photos (rooms N/E/S/W, exterior, neighborhood, key features) and set up your host voice (voice clone or AI photo-matched voice).'
                  : formatPortalCopy(portalLocale, 'blueprintApprovedNextSteps', {
                      brand: brandSnapshot?.brandName || ownerName,
                    })}
              </p>
            </div>
            {expressContinuityUrl && (
              <a
                href={expressContinuityUrl}
                className="inline-flex items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition shrink-0 shadow-md"
              >
                Continue to Continuity Photo &amp; Voice Upload →
              </a>
            )}
          </div>
        )}

        <BlueprintReviewHero
          title={filmTitle}
          logline={logline}
          heroImageUrl={heroImageUrl}
          genre={displayGenre}
          runtimeLabel={
            reviewVariant.estimatedDurationMinutes
              ? `~${reviewVariant.estimatedDurationMinutes} min`
              : typeof reviewVariant.format_length === 'string'
                ? reviewVariant.format_length
                : undefined
          }
          chapterCount={
            Array.isArray(reviewVariant.beats) ? reviewVariant.beats.length : undefined
          }
          visualStyle={
            typeof reviewVariant.visual_style === 'string' && reviewVariant.visual_style.trim()
              ? reviewVariant.visual_style
              : typeof reviewVariant.artStyle === 'string' && reviewVariant.artStyle.trim()
                ? reviewVariant.artStyle
                : undefined
          }
          visionStatement={
            typeof reviewVariant.visionStatement === 'string'
              ? reviewVariant.visionStatement
              : undefined
          }
          intendedImpact={
            typeof reviewVariant.intendedImpact === 'string'
              ? reviewVariant.intendedImpact
              : undefined
          }
          accentColor={brandSnapshot?.primaryColor}
          locale={portalLocale}
          onPlayStoryboard={reviewBeats.length > 0 ? () => openShareStoryboardPlayer(0) : undefined}
        />

        {/* Downloadable 1080p Storyboard Film MP4 Bar (provider-configurable policy) */}
        {mp4Policy !== 'disabled' && reviewBeats.length > 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Film className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-white">
                  {mp4Policy === 'paid_addon' && !mp4Unlocked
                    ? `Standalone 1080p Narrated Storyboard Film ($${mp4AddonPriceUsd})`
                    : mp4Policy === 'watermarked_preview' && !mp4Unlocked
                      ? 'Download 1080p Storyboard Preview MP4'
                      : 'Download Clean 1080p Storyboard Film MP4'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {activeMp4Entry?.status === 'queued' || activeMp4Entry?.status === 'processing'
                    ? 'Rendering 1080p MP4 with chapter narration & smooth Ken Burns motion — ready in ~1–2 minutes.'
                    : activeMp4Entry?.status === 'completed' && activeMp4Entry.downloadUrl
                      ? 'Your 1080p narrated Storyboard MP4 is ready to download and share offline with family or event guests.'
                      : mp4Policy === 'paid_addon' && !mp4Unlocked
                        ? 'Perfect for quick event screenings or family keepsakes — clean 1080p MP4 with narration & underscore.'
                        : 'Save an offline 1080p narrated MP4 of your illustrated storyboard to share with family or decision-makers.'}
                </p>
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-2">
              {activeMp4Entry?.status === 'completed' && activeMp4Entry.downloadUrl ? (
                <a
                  href={activeMp4Entry.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download 1080p MP4</span>
                </a>
              ) : activeMp4Entry?.status === 'queued' || activeMp4Entry?.status === 'processing' ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Rendering MP4…</span>
                </span>
              ) : mp4Policy === 'paid_addon' && !mp4Unlocked ? (
                !isGuestReviewer && (
                  <button
                    type="button"
                    disabled={requestingMp4}
                    onClick={() => void handleRequestStoryboardMp4('unlock_addon')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-slate-950 transition cursor-pointer"
                  >
                    {requestingMp4 ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    <span>Unlock Clean MP4 (${mp4AddonPriceUsd})</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={requestingMp4}
                  onClick={() => void handleRequestStoryboardMp4('render')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition cursor-pointer"
                >
                  {requestingMp4 ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Render 1080p MP4</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Example Finished Production Showcase Card (helps families visualize Final Production vs Storyboard) */}
        {sampleShowcaseVideo?.videoUrl && (
          <div className="rounded-xl border border-purple-500/30 bg-gradient-to-br from-purple-950/25 via-slate-900/90 to-slate-950 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-purple-300 shrink-0" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-purple-300">
                    See What a Finished Production Looks Like
                  </p>
                  <p className="text-xs text-slate-300">
                    {sampleShowcaseVideo.title} — compare this finished studio film with your illustrated Blueprint storyboard above.
                  </p>
                </div>
              </div>
            </div>
            <video
              controls
              playsInline
              preload="metadata"
              poster={sampleShowcaseVideo.thumbnailUrl || undefined}
              src={sampleShowcaseVideo.videoUrl}
              className="w-full max-h-80 rounded-lg border border-slate-800 bg-black object-contain"
            />
            {sampleShowcaseVideo.caption && (
              <p className="text-[11px] text-slate-400">{sampleShowcaseVideo.caption}</p>
            )}
          </div>
        )}

        {audioBanner}

        {localizedArSnapshot ? (
          <BlueprintShareResonancePanel
            snapshot={localizedArSnapshot}
            audio={sanitizeResonanceAudioEntryForLanguage(
              pickLangEntry(resonanceAudioByLanguage, reviewLanguage, portalLocale),
              reviewLanguage
            )}
            translationNarration={pickLangEntry(resonanceTranslations, reviewLanguage, portalLocale)}
            allowTts={allowTts}
            locale={portalLocale}
          />
        ) : null}

        <div className="space-y-5">
          {SECTION_NAV.map((s) => (
            <BlueprintReviewSection
              key={s.id}
              sectionId={s.id}
              title={formatPortalCopy(portalLocale, s.labelKey)}
              variant={reviewVariant}
              reviewLanguage={reviewLanguage}
              expanded={!!expanded[s.id]}
              onToggle={() => setExpanded((p) => ({ ...p, [s.id]: !p[s.id] }))}
              audio={sectionAudio[s.id]}
              beatAudioMap={
                s.id === 'beats'
                  ? resolveBeatAudioForLanguage(beatAudioByLanguage, reviewLanguage, portalLocale)
                      .beatAudioMap
                  : undefined
              }
              beatTranslationMap={
                s.id === 'beats'
                  ? pickLangEntry(beatTranslations, reviewLanguage, portalLocale)
                  : undefined
              }
              translationNarration={
                pickLangEntry(sectionTranslations, reviewLanguage, portalLocale)?.[s.id]
              }
              audioPlayerStatus={resolveSectionAudioPlayerStatus(
                s.id,
                sectionAudio,
                audioStatus,
                allowTts,
                audioPollStale,
                audioStartedAt
              )}
              chapterMusicUrl={s.id === 'beats' ? chapterMusicUrl : undefined}
              chapterMusicMood={s.id === 'beats' ? chapterMusicMood : undefined}
              onOpenStoryboardPlayer={s.id === 'beats' ? openShareStoryboardPlayer : undefined}
              allowTts={allowTts}
              clientMode={Boolean(shareSettings?.clientMode)}
              canFeedback={canFeedback}
              feedback={draft.sections?.[s.id]}
              onFeedbackChange={
                canFeedback
                  ? (next) => updateSectionFeedback(s.id, next)
                  : undefined
              }
              omitLoglineInCore={!!reviewVariant.logline}
              omitTitleInCore={!!reviewVariant.title}
              locale={portalLocale}
            />
          ))}
        </div>

        {allowFeedback && (!participantId ? (
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">
              {formatPortalCopy(portalLocale, 'joinToLeaveFeedbackTitle')}
            </h3>
            <p className="text-sm text-gray-400">
              {formatPortalCopy(portalLocale, 'joinToLeaveFeedbackBody', {
                owner: brandSnapshot?.brandName || ownerName,
              })}
            </p>
            <input
              type="text"
              dir={getLocaleDirection(portalLocale)}
              lang={portalLocale}
              placeholder={formatPortalCopy(portalLocale, 'yourName')}
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm"
            />
            <input
              type="email"
              dir="ltr"
              placeholder={formatPortalCopy(portalLocale, 'yourEmail')}
              value={regEmail}
              onChange={(e) => setRegEmail(e.target.value)}
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm"
            />
            <Button
              onClick={handleRegister}
              disabled={regLoading}
              className="w-full bg-purple-600 hover:bg-purple-500"
            >
              {regLoading ? '…' : formatPortalCopy(portalLocale, 'continueButton')}
            </Button>
          </div>
        ) : submitted ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
              <p className="text-emerald-300 font-medium">
                {formatPortalCopy(portalLocale, 'feedbackSubmittedTitle')}
              </p>
            </div>
            <div className="flex gap-2 border-b border-gray-800">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={cn(
                  'px-4 py-2 text-sm font-medium border-b-2 -mb-px',
                  activeTab === 'chat'
                    ? 'border-purple-500 text-purple-300'
                    : 'border-transparent text-gray-500'
                )}
              >
                {formatPortalCopy(portalLocale, 'teamChatTab')}
              </button>
            </div>
            {activeTab === 'chat' && (
              <BlueprintCollabChat
                shareToken={token}
                role="collaborator"
                participantId={participantId}
                language={reviewLanguage}
              />
            )}
          </div>
        ) : (
          <>
            <div className="flex gap-2 border-b border-gray-800">
              {(['review', 'chat'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={cn(
                    'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
                    activeTab === tab
                      ? 'border-purple-500 text-purple-300'
                      : 'border-transparent text-gray-500 hover:text-gray-300'
                  )}
                >
                  {tab === 'review'
                    ? formatPortalCopy(portalLocale, 'yourReviewTab')
                    : formatPortalCopy(portalLocale, 'teamChatTab')}
                </button>
              ))}
            </div>

            {activeTab === 'review' ? (
              <div className="rounded-xl border border-slate-700/50 bg-slate-900/40 p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    {formatPortalCopy(portalLocale, 'overallRatingLabel')}
                  </h3>
                  <span className="text-xs text-gray-500">
                    {ratedCount}/5
                  </span>
                </div>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, overallScore: n }))}
                      className={cn(
                        'w-9 h-9 rounded-lg text-sm font-medium',
                        draft.overallScore === n
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <DictationTextarea
                  lang={getSpeechLangForPortalLocale(portalLocale)}
                  dir={getLocaleDirection(portalLocale)}
                  startLabel={formatPortalCopy(portalLocale, 'tapMicToSpeak')}
                  stopLabel={formatPortalCopy(portalLocale, 'stopRecording')}
                  listeningHint={formatPortalCopy(portalLocale, 'listeningInLanguage', {
                    lang: getPortalLocaleLabel(portalLocale),
                  })}
                  placeholder={formatPortalCopy(portalLocale, 'freeformNotesPlaceholder')}
                  value={draft.freeformNotes || ''}
                  onChange={(val) => setDraft((p) => ({ ...p, freeformNotes: val }))}
                  rows={3}
                  className="bg-gray-900 border-gray-700"
                />
              </div>
            ) : (
              <BlueprintCollabChat
                shareToken={token}
                role="collaborator"
                participantId={participantId}
                language={reviewLanguage}
              />
            )}
          </>
        ))}

      </main>

      {allowFeedback && participantId && !submitted && (isGuestReviewer || shareSettings?.clientAutoReviseMode === true || !roundLimitReached) && activeTab === 'review' && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-gray-800 bg-gray-950/95 backdrop-blur px-4 py-3">
          <div className="max-w-4xl mx-auto flex items-center gap-3">
            <div className="flex-1 hidden sm:block" />
            <Button
              onClick={handleSubmitFeedback}
              disabled={submitting || !hasAnyFeedback(draft)}
              className="w-full sm:w-auto bg-purple-600 hover:bg-purple-500 disabled:opacity-50"
            >
              {submitting ? '…' : formatPortalCopy(portalLocale, 'submitReviewButton')}
            </Button>
          </div>
        </div>
      )}
      {(() => {
        const resolvedBeatAudio = resolveBeatAudioForLanguage(
          beatAudioByLanguage,
          reviewLanguage,
          portalLocale
        )
        const resolvedTransLang = resolvedBeatAudio.matchedLanguage || reviewLanguage
        return (
          <BlueprintStoryboardPlayer
            open={storyboardPlayerOpen}
            onOpenChange={setStoryboardPlayerOpen}
            mode="share"
            title={filmTitle}
            genre={displayGenre}
            variant={reviewVariant}
            heroImageUrl={heroImageUrl}
            beats={reviewBeats}
            initialChapterIndex={storyboardStartIdx}
            language={reviewLanguage}
            onLanguageChange={handleReviewLanguageChange}
            beatAudioMap={resolvedBeatAudio.beatAudioMap}
            beatTranslationMap={pickLangEntry(beatTranslations, resolvedTransLang, portalLocale)}
            availableAudioLanguages={resolvedBeatAudio.publishedBeatLanguages}
            allowTts={allowTts}
            chapterMusicUrl={chapterMusicUrl}
            chapterMusicMood={chapterMusicMood}
          />
        )
      })()}
    </div>
  )
}

'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  Camera,
  Check,
  CheckCircle2,
  Globe,
  ImagePlus,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Package,
  RefreshCw,
  ShieldCheck,
  Shirt,
  User as UserIcon,
  UserPlus,
} from 'lucide-react'
import { getLocaleDirection } from '@/i18n/locale'
import { DictationTextarea } from '@/components/ui/DictationTextarea'
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition'
import {
  formatPortalCopy,
  getPortalLocaleLabel,
  getPortalPrivacyConsentExtras,
  getSpeechLangForPortalLocale,
  resolveClientPortalLocale,
  SUPPORTED_CLIENT_PORTAL_LOCALES,
  type ClientPortalLocale,
} from '@/lib/intake/clientPortalCopy'
import type { BrandProfileSnapshot } from '@/lib/producer/producerProfileService'
import type {
  ContinuityPortalSlot,
  ContinuityScenePromptCard,
} from '@/lib/continuity/continuityPortalService'
import type { ClientAssetSubmissionMetadata } from '@/models/ClientAssetSubmission'
import { prepareImageForContinuityUpload } from '@/lib/continuity/clientImageDownscale'
import { ContinuityVoiceCaptureDrawer } from './ContinuityVoiceCaptureDrawer'
import { ContinuityLiveMediaSection } from './ContinuityLiveMediaSection'
import { PhotoVoiceNoteButton } from './PhotoVoiceNoteButton'
import { ContinuityClientPrepGuide } from './ContinuityClientPrepGuide'
import type { ClientProductionStyleId } from '@/lib/continuity/clientPrepGuideCopy'

interface UploadedItem {
  id: string
  slotId: string
  slotType: string
  slotName: string
  customerName?: string
  blobUrl: string
  mimeType?: string
  caption: string | null
  metadata?: ClientAssetSubmissionMetadata | null
  approvalStatus?: string
}

export function ContinuityClientPortal({ token }: { token: string }) {
  const searchParams = useSearchParams()
  const langParam = searchParams.get('lang')
  const isFamilyContributorInvite = searchParams.get('contributor') === '1'

  const [locale, setLocale] = useState<ClientPortalLocale>(() =>
    resolveClientPortalLocale(langParam)
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [projectTitle, setProjectTitle] = useState<string | null>(null)
  const [clientMode, setClientMode] = useState(false)
  const [allowUploads, setAllowUploads] = useState(true)
  const [allowVoiceCapture, setAllowVoiceCapture] = useState(true)
  const [allowVideoClips, setAllowVideoClips] = useState(false)
  const [brand, setBrand] = useState<BrandProfileSnapshot>({
    brandName: 'SceneFlow Studio',
    primaryColor: '#06b6d4',
    hideSceneFlowBranding: false,
  })
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [mediaRightsChecked, setMediaRightsChecked] = useState(false)
  const [zeroPrivityChecked, setZeroPrivityChecked] = useState(false)
  const [voiceLocalizationChecked, setVoiceLocalizationChecked] = useState(false)
  const [consentSaving, setConsentSaving] = useState(false)
  const nameDictationBaseRef = React.useRef('')
  const {
    supported: nameSttSupported,
    isSecure: nameSttSecure,
    isRecording: isRecordingName,
    transcript: nameTranscript,
    start: startNameDictation,
    stop: stopNameDictation,
    setTranscript: setNameTranscript,
  } = useSpeechRecognition({ lang: getSpeechLangForPortalLocale(locale) })

  useEffect(() => {
    if (!nameTranscript) return
    const base = nameDictationBaseRef.current.trim()
    setCustomerName(base ? `${base} ${nameTranscript}` : nameTranscript)
  }, [nameTranscript])

  const [slots, setSlots] = useState<ContinuityPortalSlot[]>([])
  const [scenePromptCards, setScenePromptCards] = useState<ContinuityScenePromptCard[]>([])
  const [preferredProductionStyle, setPreferredProductionStyle] =
    useState<ClientProductionStyleId | null>(null)
  const [savingStyle, setSavingStyle] = useState(false)
  const [isRealEstate, setIsRealEstate] = useState(false)
  const [tourDeliveryMode, setTourDeliveryMode] = useState<
    'stills_audio' | 'full_motion_video' | null
  >(null)
  const [savingDeliveryMode, setSavingDeliveryMode] = useState(false)
  const [preVisScreeningRoomUrl, setPreVisScreeningRoomUrl] = useState<string | null>(null)
  const [uploads, setUploads] = useState<UploadedItem[]>([])
  const [inviteCopied, setInviteCopied] = useState(false)
  const [roundsUsed, setRoundsUsed] = useState(0)
  const [maxRounds, setMaxRounds] = useState(3)
  const [approvalStatus, setApprovalStatus] = useState<string>('pending_review')
  const [generalNotes, setGeneralNotes] = useState('')
  const [pronunciationNotes, setPronunciationNotes] = useState('')

  const [uploadingSlotId, setUploadingSlotId] = useState<string | null>(null)
  const [uploadNotice, setUploadNotice] = useState<string | null>(null)
  const [decisions, setDecisions] = useState<
    Record<string, { decision: 'approved' | 'revision_requested'; note: string }>
  >({})
  const [submittingReview, setSubmittingReview] = useState(false)
  const [reviewSubmitted, setReviewSubmitted] = useState(false)

  const loadPortal = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/share/continuity/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setError(data.error || 'Continuity link not found')
        return
      }
      if (data.brandProfile) setBrand(data.brandProfile)
      if (data.projectTitle) setProjectTitle(data.projectTitle)
      setClientMode(Boolean(data.clientMode))
      setAllowUploads(data.allowUploads !== false)
      setAllowVoiceCapture(data.allowVoiceCapture !== false)
      setAllowVideoClips(Boolean(data.allowVideoClips))
      if (data.locale && !langParam) {
        const resolvedDataLocale = resolveClientPortalLocale(data.locale)
        if (
          resolvedDataLocale === 'en' &&
          !data.consentAccepted &&
          typeof navigator !== 'undefined' &&
          navigator.language
        ) {
          setLocale(resolveClientPortalLocale(navigator.language))
        } else {
          setLocale(resolvedDataLocale)
        }
      }
      const localContributorKey = `continuity_contributor:${token}`
      const savedContributorName =
        typeof window !== 'undefined' ? window.sessionStorage.getItem(localContributorKey) : null
      if (isFamilyContributorInvite && !savedContributorName) {
        // Invited family member signs in with their own name & media-rights consent
        setConsentAccepted(false)
        setCustomerName('')
      } else {
        setConsentAccepted(Boolean(data.consentAccepted) || Boolean(savedContributorName))
        if (savedContributorName) setCustomerName(savedContributorName)
        else if (data.customerName) setCustomerName(data.customerName)
      }
      if (data.generalNotes) setGeneralNotes(data.generalNotes)
      if (data.pronunciationNotes) setPronunciationNotes(data.pronunciationNotes)

      const loadedSlots: ContinuityPortalSlot[] = Array.isArray(data.slots) ? data.slots : []
      setSlots(loadedSlots)
      setScenePromptCards(Array.isArray(data.scenePromptCards) ? data.scenePromptCards : [])
      setPreferredProductionStyle(data.preferredProductionStyle || null)
      setIsRealEstate(Boolean(data.isRealEstate))
      setTourDeliveryMode(
        data.tourDeliveryMode === 'full_motion_video'
          ? 'full_motion_video'
          : data.tourDeliveryMode === 'stills_audio'
            ? 'stills_audio'
            : data.isRealEstate
              ? 'stills_audio'
              : null
      )
      const initialDecisions: Record<
        string,
        { decision: 'approved' | 'revision_requested'; note: string }
      > = {}
      loadedSlots.forEach((s) => {
        initialDecisions[s.slotId] = {
          decision: s.clientDecision === 'revision_requested' ? 'revision_requested' : 'approved',
          note: s.clientNote || '',
        }
      })
      setDecisions(initialDecisions)
      setUploads(Array.isArray(data.submissions) ? data.submissions : [])
      setRoundsUsed(Number(data.roundsUsed || 0))
      setMaxRounds(Number(data.maxRounds || 3))
      setApprovalStatus(data.approvalStatus || 'pending_review')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load continuity portal')
    } finally {
      setLoading(false)
    }
  }, [token, langParam, isFamilyContributorInvite])

  useEffect(() => {
    void loadPortal()
  }, [loadPortal])

  const handleConsent = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isRecordingName) stopNameDictation()
    if (!customerName.trim() || !mediaRightsChecked || (clientMode && !zeroPrivityChecked)) return
    setConsentSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/share/continuity/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'consent',
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim() || undefined,
          attestedMediaRights: mediaRightsChecked,
          acknowledgedZeroPrivity: clientMode ? zeroPrivityChecked : true,
          consentedVisualLikeness: mediaRightsChecked,
          consentedVoiceLocalization: voiceLocalizationChecked,
          locale,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not record consent')
        return
      }
      setConsentAccepted(true)
      if (typeof window !== 'undefined' && customerName.trim()) {
        window.sessionStorage.setItem(`continuity_contributor:${token}`, customerName.trim())
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
    } finally {
      setConsentSaving(false)
    }
  }

  const handleFilesSelected = async (
    slot: ContinuityPortalSlot,
    fileList: FileList | null | undefined,
    compassDirection?: 'N' | 'E' | 'S' | 'W'
  ) => {
    if (!fileList || fileList.length === 0) return
    const selectedFiles = Array.from(fileList).slice(0, 5)
    setUploadingSlotId(slot.slotId)
    setUploadNotice(null)
    setError(null)
    try {
      for (const rawFile of selectedFiles) {
        const preparedFile = await prepareImageForContinuityUpload(rawFile)
        const fd = new FormData()
        fd.append('file', preparedFile)
        fd.append('slotId', slot.slotId)
        fd.append('slotType', slot.slotType)
        fd.append('slotName', compassDirection ? `${slot.name} (${compassDirection} Wall)` : slot.name)
        if (compassDirection) fd.append('compassDirection', compassDirection)
        if (slot.propertyCategory) fd.append('propertyCategory', slot.propertyCategory)
        if (customerName.trim()) fd.append('reviewerName', customerName.trim())
        const note = decisions[slot.slotId]?.note
        if (note) fd.append('caption', note)

        const res = await fetch(`/api/share/continuity/${encodeURIComponent(token)}/upload`, {
          method: 'POST',
          body: fd,
        })
        const data = await res.json()
        if (!res.ok || !data.success) {
          setError(data.error || 'Upload failed')
          return
        }
        setUploads((prev) => [data.submission, ...prev])
      }
      setUploadNotice(
        compassDirection
          ? `Uploaded ${compassDirection} wall photo for ${slot.name}.`
          : formatPortalCopy(locale, 'photoUploadedClean')
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploadingSlotId(null)
    }
  }

  const handleSelectTourDeliveryMode = async (mode: 'stills_audio' | 'full_motion_video') => {
    setTourDeliveryMode(mode)
    setSavingDeliveryMode(true)
    try {
      await fetch(`/api/share/continuity/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_tour_delivery_mode',
          tourDeliveryMode: mode,
        }),
      })
    } catch {
      // Non-fatal preference save
    } finally {
      setSavingDeliveryMode(false)
    }
  }

  const handleSelectProductionStyle = async (style: ClientProductionStyleId) => {
    setPreferredProductionStyle(style)
    setSavingStyle(true)
    try {
      await fetch(`/api/share/continuity/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_production_style',
          preferredProductionStyle: style,
        }),
      })
    } catch {
      // Non-fatal preference save
    } finally {
      setSavingStyle(false)
    }
  }

  const handleSubmitReview = async () => {
    setSubmittingReview(true)
    setError(null)
    try {
      const slotDecisions = slots.map((s) => ({
        slotId: s.slotId,
        decision: decisions[s.slotId]?.decision || 'approved',
        note: decisions[s.slotId]?.note || undefined,
      }))
      const res = await fetch(`/api/share/continuity/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewerName: customerName.trim() || 'Reviewer',
          generalNotes: generalNotes.trim() || undefined,
          pronunciationNotes: pronunciationNotes.trim() || undefined,
          slotDecisions,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not submit continuity review')
        return
      }
      setApprovalStatus(data.approvalStatus)
      setRoundsUsed(data.roundsUsed)
      if (data.expressPipeline?.screeningRoomUrl) {
        setPreVisScreeningRoomUrl(data.expressPipeline.screeningRoomUrl)
      }
      setReviewSubmitted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
    } finally {
      setSubmittingReview(false)
    }
  }

  const accentColor = brand.primaryColor || '#06b6d4'
  const roundLimitReached =
    clientMode && (roundsUsed >= maxRounds || approvalStatus === 'approved')

  const renderSection = (
    types: Array<ContinuityPortalSlot['slotType']>,
    heading: string,
    Icon: typeof UserIcon,
    customGroup?: ContinuityPortalSlot[]
  ) => {
    const group = customGroup ?? slots.filter((s) => types.includes(s.slotType))
    if (group.length === 0) return null
    return (
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <Icon className="w-5 h-5 text-cyan-400 shrink-0" />
          <span>{heading}</span>
          <span className="text-xs font-normal text-slate-400">({group.length})</span>
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          {group.map((slot) => {
            const slotUploads = uploads.filter(
              (u) =>
                u.slotId === slot.slotId &&
                u.slotType !== 'character_voice' &&
                u.slotType !== 'live_video' &&
                u.slotType !== 'story_audio'
            )
            const characterVoiceUploads =
              slot.slotType === 'character'
                ? uploads.filter(
                    (u) =>
                      u.slotType === 'character_voice' &&
                      (u.slotId === `voice:${slot.slotId}` ||
                        u.slotId === slot.slotId ||
                        u.metadata?.targetCharacterId === slot.slotId)
                  )
                : []
            const currentDecision = decisions[slot.slotId]?.decision || 'approved'
            const isUploading = uploadingSlotId === slot.slotId
            return (
              <div
                key={slot.slotId}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-white leading-snug">{slot.name}</h3>
                    {slot.role ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 shrink-0">
                        {slot.role}
                      </span>
                    ) : slot.slotType === 'wardrobe' ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 shrink-0">
                        Wardrobe
                      </span>
                    ) : slot.slotType === 'location_version' ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                        Set State
                      </span>
                    ) : null}
                  </div>
                  {slot.description && (
                    <p className="text-sm text-slate-400 mt-1 leading-relaxed">
                      {slot.description}
                    </p>
                  )}
                </div>

                {slot.referenceImageUrl ? (
                  <div className="rounded-xl overflow-hidden border border-slate-800 bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={slot.referenceImageUrl}
                      alt={slot.name}
                      className="w-full h-48 object-cover"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-4 py-6 text-center text-xs text-slate-400">
                    {formatPortalCopy(locale, 'referencePhotoNeeded')}
                  </div>
                )}

                {slotUploads.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-emerald-300">
                      {formatPortalCopy(locale, 'uploadedPhotosCount', {
                        count: slotUploads.length,
                      })}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {slotUploads.map((u) => (
                        <div key={u.id} className="space-y-1">
                          <div className="relative">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={u.blobUrl}
                              alt={u.slotName}
                              className="h-24 w-full rounded-lg object-cover border border-emerald-500/40"
                            />
                            {u.metadata?.compassDirection && (
                              <span className="absolute top-1 left-1 rounded bg-cyan-500/90 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow">
                                {u.metadata.compassDirection} Wall
                              </span>
                            )}
                            {u.customerName && (
                              <span className="absolute bottom-1 left-1 right-1 truncate rounded bg-black/70 px-1.5 py-0.5 text-[9px] text-slate-200">
                                by {u.customerName}
                              </span>
                            )}
                          </div>
                          {allowUploads && (
                            <PhotoVoiceNoteButton
                              token={token}
                              submission={u}
                              onUpdated={(updated) => {
                                setUploads((prev) =>
                                  prev.map((item) => (item.id === updated.id ? updated : item))
                                )
                                setUploadNotice(`Photo story saved for ${u.slotName}`)
                              }}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {allowUploads &&
                  Array.isArray(slot.compassDirections) &&
                  slot.compassDirections.length > 0 && (
                    <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/15 p-3 space-y-2">
                      <p className="text-[11px] font-semibold text-cyan-200">
                        4-Wall Room Capture (N / E / S / W) — tap each wall direction to upload:
                      </p>
                      <div className="grid grid-cols-4 gap-2">
                        {(['N', 'E', 'S', 'W'] as const).map((dir) => {
                          const hasDirPhoto = slotUploads.some(
                            (u) => u.metadata?.compassDirection === dir
                          )
                          return (
                            <label
                              key={dir}
                              className={`cursor-pointer flex flex-col items-center justify-center rounded-lg border px-2 py-2 text-center transition ${
                                hasDirPhoto
                                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                                  : 'border-slate-700 bg-slate-950/80 text-slate-300 hover:border-cyan-400/60 hover:text-white'
                              }`}
                            >
                              <span className="text-xs font-extrabold">{dir}</span>
                              <span className="text-[10px] opacity-80">
                                {hasDirPhoto ? 'Done ✓' : 'Upload'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                disabled={isUploading}
                                onChange={(e) => {
                                  void handleFilesSelected(slot, e.target.files, dir)
                                  e.currentTarget.value = ''
                                }}
                              />
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )}

                {allowUploads && slot.slotType !== 'character_voice' && (
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Gallery / File Picker (no forced `capture` attribute so iOS/Android Camera Roll works!) */}
                    <label
                      title={formatPortalCopy(locale, 'uploadReferencePhoto')}
                      className="cursor-pointer flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 text-xs sm:text-sm font-medium text-white transition"
                    >
                      {isUploading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>{formatPortalCopy(locale, 'uploadingPhoto')}</span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="w-4 h-4 text-cyan-400 shrink-0" />
                          <span>{formatPortalCopy(locale, 'uploadReferencePhoto')}</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        multiple={slot.slotType !== 'host_angle'}
                        className="hidden"
                        disabled={isUploading}
                        onChange={(e) => {
                          void handleFilesSelected(slot, e.target.files)
                          e.currentTarget.value = ''
                        }}
                      />
                    </label>

                    {/* Direct Mobile Camera Snap Button (front selfie camera for face angles, rear camera for full-body/locations/props) */}
                    <label
                      title={formatPortalCopy(locale, 'cameraSnapLabel')}
                      className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 transition"
                    >
                      <Camera className="w-4 h-4 text-purple-400 shrink-0" />
                      <span>{formatPortalCopy(locale, 'cameraSnapLabel')}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture={
                          slot.slotType === 'host_angle' &&
                          (slot as { hostEnrollmentAngle?: string }).hostEnrollmentAngle !==
                            'full_body_wardrobe'
                            ? 'user'
                            : 'environment'
                        }
                        className="hidden"
                        disabled={isUploading}
                        onChange={(e) => {
                          void handleFilesSelected(slot, e.target.files)
                          e.currentTarget.value = ''
                        }}
                      />
                    </label>
                  </div>
                )}

                {(slot.slotType === 'character' || slot.slotType === 'character_voice') &&
                  allowVoiceCapture && (
                  <ContinuityVoiceCaptureDrawer
                    token={token}
                    characterSlotId={
                      slot.slotType === 'character_voice' && slot.parentId
                        ? `character:${slot.parentId}`
                        : slot.slotId
                    }
                    characterName={slot.parentName || slot.name}
                    locale={locale}
                    reviewerName={customerName}
                    characterPhotoUrl={slotUploads[0]?.blobUrl || slot.referenceImageUrl}
                    isRealEstate={isRealEstate}
                    hasExistingVoiceProfile={slot.hasVoiceProfile}
                    existingVoiceSummary={slot.voiceSummary}
                    existingVoiceSubmissions={characterVoiceUploads}
                    onUploaded={(submission) => {
                      setUploads((prev) => [submission, ...prev])
                      setUploadNotice(
                        submission.metadata?.voiceSource === 'photo_matched_ai'
                          ? `AI voice matched from photo for ${slot.parentName || slot.name}`
                          : `Voice sample & spoken consent saved for ${slot.parentName || slot.name}`
                      )
                    }}
                  />
                )}

                {!roundLimitReached && (
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        title={formatPortalCopy(locale, 'approveItem')}
                        onClick={() =>
                          setDecisions((prev) => ({
                            ...prev,
                            [slot.slotId]: {
                              decision: 'approved',
                              note: prev[slot.slotId]?.note || '',
                            },
                          }))
                        }
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                          currentDecision === 'approved'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{formatPortalCopy(locale, 'approveItem')}</span>
                      </button>
                      <button
                        type="button"
                        title={formatPortalCopy(locale, 'needsAdjustment')}
                        onClick={() =>
                          setDecisions((prev) => ({
                            ...prev,
                            [slot.slotId]: {
                              decision: 'revision_requested',
                              note: prev[slot.slotId]?.note || '',
                            },
                          }))
                        }
                        className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                          currentDecision === 'revision_requested'
                            ? 'bg-amber-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {formatPortalCopy(locale, 'needsAdjustment')}
                        </span>
                      </button>
                    </div>
                    {currentDecision === 'revision_requested' && (
                      <DictationTextarea
                        rows={2}
                        lang={getSpeechLangForPortalLocale(locale)}
                        dir={getLocaleDirection(locale)}
                        startLabel={formatPortalCopy(locale, 'tapMicToSpeak')}
                        stopLabel={formatPortalCopy(locale, 'stopRecording')}
                        listeningHint={formatPortalCopy(locale, 'listeningInLanguage', {
                          lang: getPortalLocaleLabel(locale),
                        })}
                        value={decisions[slot.slotId]?.note || ''}
                        onChange={(val) =>
                          setDecisions((prev) => ({
                            ...prev,
                            [slot.slotId]: {
                              decision: 'revision_requested',
                              note: val,
                            },
                          }))
                        }
                        placeholder={formatPortalCopy(locale, 'slotRevisionPlaceholder')}
                        className="w-full rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-cyan-400" />
      </div>
    )
  }

  return (
    <div
      dir={getLocaleDirection(locale)}
      lang={locale}
      className="min-h-screen bg-slate-950 text-slate-100 flex flex-col"
    >
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={brand.logoUrl}
              alt={brand.brandName}
              className="h-9 w-9 rounded-lg object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div
              className="h-9 w-9 rounded-lg flex items-center justify-center text-white font-bold text-sm shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              {brand.brandName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-semibold text-white truncate">
              {projectTitle
                ? `${projectTitle} · Continuity`
                : formatPortalCopy(locale, 'producedBy', { brand: brand.brandName })}
            </div>
            <div className="text-xs text-slate-400">
              {clientMode
                ? formatPortalCopy(locale, 'roundBadge', { used: roundsUsed, max: maxRounds })
                : formatPortalCopy(locale, 'producedBy', { brand: brand.brandName })}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {consentAccepted && (
            <button
              type="button"
              onClick={() => {
                if (typeof window === 'undefined') return
                const inviteUrl = `${window.location.origin}/share/continuity/${encodeURIComponent(token)}?lang=${encodeURIComponent(locale)}&contributor=1`
                void navigator.clipboard?.writeText(inviteUrl).catch(() => {})
                setInviteCopied(true)
                setUploadNotice(
                  'Family contributor link copied! Anyone who opens it can sign in with their own name and add photos or memories.'
                )
                setTimeout(() => setInviteCopied(false), 2500)
              }}
              title="Copy a link so family members or teammates can add their own photos and memories"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition"
            >
              {inviteCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <UserPlus className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {inviteCopied ? 'Invite Copied' : 'Invite Family'}
              </span>
            </button>
          )}
          <Globe className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            aria-label={formatPortalCopy(locale, 'languageLabel')}
            value={locale}
            onChange={(e) => setLocale(e.target.value as ClientPortalLocale)}
            className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-sm text-white"
          >
            {SUPPORTED_CLIENT_PORTAL_LOCALES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8 pb-28">
        {error && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}
        {uploadNotice && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {uploadNotice}
          </div>
        )}

        {!consentAccepted ? (
          <form
            onSubmit={handleConsent}
            lang={locale}
            dir={getLocaleDirection(locale)}
            className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 sm:p-8 space-y-5 max-w-2xl mx-auto"
          >
            {/* Prominent In-Card 7-Language Quick Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                {formatPortalCopy(locale, 'languageLabel')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {SUPPORTED_CLIENT_PORTAL_LOCALES.map((loc) => {
                  const active = loc.code === locale
                  return (
                    <button
                      key={loc.code}
                      type="button"
                      onClick={() => {
                        if (isRecordingName) stopNameDictation()
                        setLocale(loc.code)
                      }}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium border transition ${
                        active
                          ? 'bg-cyan-600/30 border-cyan-400/60 text-white shadow-sm'
                          : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      {loc.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <ShieldCheck className="w-7 h-7 text-cyan-400 shrink-0" />
              <div>
                <h1 className="text-xl font-bold text-white">
                  {formatPortalCopy(locale, 'consentTitle')}
                </h1>
                <p className="text-sm text-slate-400">
                  {formatPortalCopy(locale, 'consentSubtitle')}
                </p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  {formatPortalCopy(locale, 'yourName')} *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    dir={getLocaleDirection(locale)}
                    lang={locale}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={formatPortalCopy(locale, 'yourName')}
                    className={`w-full rounded-xl bg-slate-950 border border-slate-700 py-2.5 text-white ${
                      nameSttSupported && nameSttSecure
                        ? getLocaleDirection(locale) === 'rtl'
                          ? 'pl-11 pr-3.5'
                          : 'pl-3.5 pr-11'
                        : 'px-3.5'
                    }`}
                  />
                  {nameSttSupported && nameSttSecure && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isRecordingName) {
                          stopNameDictation()
                          nameDictationBaseRef.current = customerName
                          setNameTranscript('')
                        } else {
                          nameDictationBaseRef.current = customerName
                          setNameTranscript('')
                          startNameDictation()
                        }
                      }}
                      title={
                        isRecordingName
                          ? formatPortalCopy(locale, 'stopRecording')
                          : formatPortalCopy(locale, 'tapMicToSpeak')
                      }
                      aria-label={
                        isRecordingName
                          ? formatPortalCopy(locale, 'stopRecording')
                          : formatPortalCopy(locale, 'tapMicToSpeak')
                      }
                      className={`absolute top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition ${
                        getLocaleDirection(locale) === 'rtl' ? 'left-2' : 'right-2'
                      } ${
                        isRecordingName
                          ? 'bg-red-600 text-white animate-pulse'
                          : 'bg-slate-800 hover:bg-slate-700 text-cyan-300'
                      }`}
                    >
                      {isRecordingName ? (
                        <MicOff className="w-4 h-4" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
                {isRecordingName && (
                  <p className="text-xs text-emerald-400 mt-1">
                    {formatPortalCopy(locale, 'listeningInLanguage', {
                      lang: getPortalLocaleLabel(locale),
                    })}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm text-slate-300 mb-1">
                  {formatPortalCopy(locale, 'yourEmail')}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-white"
                />
              </div>
            </div>
            <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <input
                type="checkbox"
                required
                checked={mediaRightsChecked}
                onChange={(e) => setMediaRightsChecked(e.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span className="text-sm text-slate-300">
                {formatPortalCopy(locale, 'mediaRightsLabel')}
              </span>
            </label>
            {clientMode && (
              <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <input
                  type="checkbox"
                  required
                  checked={zeroPrivityChecked}
                  onChange={(e) => setZeroPrivityChecked(e.target.checked)}
                  className="mt-1 h-4 w-4"
                />
                <span className="text-sm text-slate-300">
                  {formatPortalCopy(locale, 'zeroPrivityLabel', { brand: brand.brandName })}
                </span>
              </label>
            )}
            <label className="flex items-start gap-3 cursor-pointer rounded-xl border border-slate-800/80 bg-slate-950/40 p-3.5">
              <input
                type="checkbox"
                checked={voiceLocalizationChecked}
                onChange={(e) => setVoiceLocalizationChecked(e.target.checked)}
                className="mt-1 h-4 w-4"
              />
              <span className="text-xs text-slate-300 leading-relaxed">
                {getPortalPrivacyConsentExtras(locale).voiceLocalizationLabel}
              </span>
            </label>
            <p className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200/90">
              {getPortalPrivacyConsentExtras(locale).privacyHygieneNote}
            </p>
            {brand.customTermsUrl && (
              <div className="text-xs">
                <a
                  href={brand.customTermsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-300 hover:text-cyan-200 underline underline-offset-4"
                >
                  {formatPortalCopy(locale, 'viewStudioTerms', {
                    brand: brand.brandName,
                  })}
                </a>
              </div>
            )}
            <button
              type="submit"
              disabled={
                consentSaving ||
                !customerName.trim() ||
                !mediaRightsChecked ||
                (clientMode && !zeroPrivityChecked)
              }
              className="w-full rounded-xl py-3 text-base font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: accentColor }}
            >
              {consentSaving ? '...' : formatPortalCopy(locale, 'acceptAndBegin')}
            </button>
          </form>
        ) : (
          <>
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-white">
                  {formatPortalCopy(locale, 'continuityPortalTitle')}
                </h1>
                <p className="text-slate-400 mt-1">
                  {formatPortalCopy(locale, 'continuityPortalSubtitle')}
                </p>
              </div>

              <ContinuityClientPrepGuide
                projectTitle={projectTitle || brand.brandName}
                brandName={brand.brandName}
                locale={locale}
                allowUploads={allowUploads}
                allowVoiceCapture={allowVoiceCapture}
                allowVideoClips={allowVideoClips}
                hasPromptCards={scenePromptCards.length > 0}
                preferredStyle={preferredProductionStyle}
                savingStyle={savingStyle}
                onSelectStyle={(style) => void handleSelectProductionStyle(style)}
                isRealEstate={isRealEstate}
                tourDeliveryMode={tourDeliveryMode}
                savingDeliveryMode={savingDeliveryMode}
                onSelectTourDeliveryMode={(mode) => void handleSelectTourDeliveryMode(mode)}
              />

              {!roundLimitReached && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                  {!clientMode && (
                    <label className="block text-xs text-slate-300">
                      {formatPortalCopy(locale, 'yourName')}
                      <input
                        type="text"
                        dir={getLocaleDirection(locale)}
                        lang={locale}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={formatPortalCopy(locale, 'yourName')}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white"
                      />
                    </label>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-cyan-200 mb-1">
                      {formatPortalCopy(locale, 'pronunciationGuideLabel')}
                    </label>
                    <DictationTextarea
                      rows={2}
                      lang={getSpeechLangForPortalLocale(locale)}
                      dir={getLocaleDirection(locale)}
                      startLabel={formatPortalCopy(locale, 'tapMicToSpeak')}
                      stopLabel={formatPortalCopy(locale, 'stopRecording')}
                      listeningHint={formatPortalCopy(locale, 'listeningInLanguage', {
                        lang: getPortalLocaleLabel(locale),
                      })}
                      value={pronunciationNotes}
                      onChange={setPronunciationNotes}
                      placeholder={formatPortalCopy(locale, 'pronunciationGuidePlaceholder')}
                      className="w-full rounded-xl bg-slate-950 border border-cyan-500/30 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {formatPortalCopy(locale, 'overallContinuityNoteLabel')}
                    </label>
                    <DictationTextarea
                      rows={2}
                      lang={getSpeechLangForPortalLocale(locale)}
                      dir={getLocaleDirection(locale)}
                      startLabel={formatPortalCopy(locale, 'tapMicToSpeak')}
                      stopLabel={formatPortalCopy(locale, 'stopRecording')}
                      listeningHint={formatPortalCopy(locale, 'listeningInLanguage', {
                        lang: getPortalLocaleLabel(locale),
                      })}
                      value={generalNotes}
                      onChange={setGeneralNotes}
                      placeholder={formatPortalCopy(locale, 'overallContinuityNotePlaceholder')}
                      className="w-full rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                    />
                  </div>
                </div>
              )}
            </div>

            {reviewSubmitted || approvalStatus === 'approved' ? (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <CheckCircle2 className="w-9 h-9 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-base sm:text-lg font-bold text-white">
                      {approvalStatus === 'approved'
                        ? formatPortalCopy(locale, 'continuityApprovedBanner')
                        : formatPortalCopy(locale, 'continuityChangesSentBanner', {
                            brand: brand.brandName,
                          })}
                    </div>
                    <div className="text-sm text-slate-300">
                      {preVisScreeningRoomUrl
                        ? 'Your 4K Pre-Vis has been auto-generated for review & feedback. Your PM will orchestrate any revisions and final production.'
                        : formatPortalCopy(locale, 'interviewCompletedBody', {
                            brand: brand.brandName,
                          })}
                    </div>
                  </div>
                </div>
                {preVisScreeningRoomUrl && (
                  <a
                    href={preVisScreeningRoomUrl}
                    className="inline-flex items-center justify-center rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition shrink-0"
                  >
                    Open 4K Pre-Vis Review →
                  </a>
                )}
              </div>
            ) : null}

            {isRealEstate ? (
              <>
                {renderSection(
                  ['character'],
                  'Agents & Homeowners (On-Camera / Voiceover)',
                  UserIcon,
                  slots.filter((s) => s.slotType === 'character')
                )}
                {renderSection(
                  ['location', 'location_version'],
                  'Exterior & Curb Appeal',
                  MapPin,
                  slots.filter(
                    (s) =>
                      (s.slotType === 'location' || s.slotType === 'location_version') &&
                      s.propertyCategory === 'exterior'
                  )
                )}
                {renderSection(
                  ['location', 'location_version'],
                  'Interior Rooms (Upload N / E / S / W Wall Photos)',
                  Camera,
                  slots.filter(
                    (s) =>
                      (s.slotType === 'location' || s.slotType === 'location_version') &&
                      (s.propertyCategory === 'room' || !s.propertyCategory)
                  )
                )}
                {renderSection(
                  ['location', 'location_version'],
                  'Neighborhood Features & Lifestyle',
                  Globe,
                  slots.filter(
                    (s) =>
                      (s.slotType === 'location' || s.slotType === 'location_version') &&
                      s.propertyCategory === 'neighborhood'
                  )
                )}
                {renderSection(
                  ['prop'],
                  'Key Home Features & Upgrades',
                  Package,
                  slots.filter((s) => s.slotType === 'prop')
                )}
                {renderSection(['wardrobe'], formatPortalCopy(locale, 'wardrobesHeading'), Shirt)}
              </>
            ) : (
              <>
                {renderSection(
                  ['character'],
                  formatPortalCopy(locale, 'charactersHeading'),
                  UserIcon
                )}
                {renderSection(
                  ['wardrobe'],
                  formatPortalCopy(locale, 'wardrobesHeading'),
                  Shirt
                )}
                {renderSection(
                  ['location', 'location_version'],
                  formatPortalCopy(locale, 'locationsHeading'),
                  MapPin
                )}
                {renderSection(['prop'], formatPortalCopy(locale, 'propsHeading'), Package)}
              </>
            )}

            {allowVideoClips && (
              <ContinuityLiveMediaSection
                token={token}
                locale={locale}
                reviewerName={customerName}
                characterSlots={slots.filter((s) => s.slotType === 'character')}
                scenePromptCards={scenePromptCards}
                uploadedMedia={uploads.filter(
                  (u) => u.slotType === 'live_video' || u.slotType === 'story_audio'
                )}
                onUploaded={(submission) => {
                  setUploads((prev) => [submission, ...prev])
                  setUploadNotice(`Clip saved: ${submission.slotName}`)
                }}
              />
            )}
          </>
        )}
      </main>

      {consentAccepted && !roundLimitReached && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400 hidden sm:inline">
              {slots.filter((s) => (decisions[s.slotId]?.decision || 'approved') === 'approved')
                .length}{' '}
              / {slots.length} approved
            </span>
            <button
              type="button"
              disabled={submittingReview}
              onClick={handleSubmitReview}
              className="w-full sm:w-auto rounded-xl px-6 py-3 text-sm sm:text-base font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: accentColor }}
            >
              {submittingReview ? '...' : formatPortalCopy(locale, 'submitContinuityReview')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

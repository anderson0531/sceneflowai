'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AtSign, CheckCircle2, QrCode, ShieldCheck, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import {
  computeHostEnrollmentReadiness,
  isVerifiedAvatarBundle,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import { HostEnrollmentQrModal } from './scene-production/HostEnrollmentQrModal'

interface SharedAvatarHandleItem {
  assetId: string
  characterId: string
  name: string
  avatarHandle: string | null
  verified: boolean
  biometricStatus: string
  facePlateCount: number
  hasFullBodyWardrobe: boolean
  hasVoiceClone: boolean
  front0DegUrl?: string | null
  consentVerifiedAt?: string | null
}

export interface VerifiedAvatarHandlesBarProps {
  projectId?: string
  characters?: Array<{
    id?: string
    name?: string
    libraryAssetId?: string
    avatarHandle?: string | null
    referenceImage?: string
    hostIdentityBundle?: Partial<HostIdentityBundle> | null
  }>
  locale?: string
}

/**
 * Continuity Vault Verified @handle Avatars Strip.
 *
 * Shows verified & pending reusable handles (`@me`, `@cohost`, guests) from BOTH
 * the current project and the user's shared Continuity Library, and launches the
 * QR-mandatory biometric enrollment & deletion modal directly from the Vault.
 */
export function VerifiedAvatarHandlesBar({
  projectId,
  characters = [],
  locale = 'en',
}: VerifiedAvatarHandlesBarProps) {
  const [sharedHandles, setSharedHandles] = useState<SharedAvatarHandleItem[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedChar, setSelectedChar] = useState<{
    id?: string
    name?: string
    handle?: string | null
  } | null>(null)

  const loadSharedHandles = useCallback(() => {
    void fetch('/api/continuity/avatar-handles')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.handles)) {
          setSharedHandles(data.handles)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadSharedHandles()
    const onUpdated = () => loadSharedHandles()
    window.addEventListener('project-updated', onUpdated)
    return () => window.removeEventListener('project-updated', onUpdated)
  }, [loadSharedHandles])

  const mergedHandles = useMemo(() => {
    const byKey = new Map<string, SharedAvatarHandleItem>()
    for (const item of sharedHandles) {
      const key = item.avatarHandle || item.assetId
      byKey.set(key, item)
    }
    for (const ch of characters) {
      const bundle = ch.hostIdentityBundle
      const handle = ch.avatarHandle || bundle?.avatarHandle || null
      if (!handle && !bundle) continue
      if (bundle?.biometricStatus === 'deleted') continue
      const readiness = computeHostEnrollmentReadiness(bundle)
      const key = handle || ch.id || ch.name || 'char'
      const existing = byKey.get(key)
      if (!existing || isVerifiedAvatarBundle(bundle)) {
        byKey.set(key, {
          assetId: ch.libraryAssetId || bundle?.libraryAssetId || ch.id || key,
          characterId: ch.id || bundle?.characterId || key,
          name: ch.name || bundle?.displayName || 'Cast Member',
          avatarHandle: handle,
          verified: isVerifiedAvatarBundle(bundle),
          biometricStatus: bundle?.biometricStatus || 'draft',
          facePlateCount: readiness.facePlateCount,
          hasFullBodyWardrobe: readiness.hasFullBodyWardrobe,
          hasVoiceClone: readiness.isReadyForVoiceClone,
          front0DegUrl: bundle?.plates?.front0DegUrl || ch.referenceImage || null,
          consentVerifiedAt: bundle?.consent?.verifiedAt || null,
        })
      }
    }
    return [...byKey.values()]
  }, [sharedHandles, characters])

  const primaryCharacter = characters[0]
  const hasMeHandle = mergedHandles.some((h) => h.avatarHandle === '@me')

  if (!projectId && mergedHandles.length === 0) return null

  return (
    <div className="mb-3 rounded-xl border border-slate-700/70 bg-slate-900/75 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="h-4 w-4 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white flex items-center gap-1.5">
              <span>Verified `@handle` Avatars</span>
              <span className="text-[10px] font-normal text-slate-400 hidden sm:inline">
                Shared across your Continuity Library
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Type <code className="text-cyan-300">@me</code> or <code className="text-cyan-300">@cohost</code> in any prompt to auto-inject verified 3-angle face plates & voice.
            </p>
          </div>
        </div>

        {projectId && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setSelectedChar({
                id: primaryCharacter?.id,
                name: primaryCharacter?.name || 'Host',
                handle: hasMeHandle ? '@cohost' : '@me',
              })
              setModalOpen(true)
            }}
            className="h-8 text-xs border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 shrink-0"
          >
            <QrCode className="mr-1.5 h-3.5 w-3.5" />
            {hasMeHandle ? 'Enroll Co-Host / Cast (QR)' : 'Enroll @me Avatar (QR)'}
          </Button>
        )}
      </div>

      {mergedHandles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {mergedHandles.map((item) => (
            <button
              key={`${item.assetId}-${item.avatarHandle || item.name}`}
              type="button"
              onClick={() => {
                if (!projectId) return
                setSelectedChar({
                  id: item.characterId,
                  name: item.name,
                  handle: item.avatarHandle || '@me',
                })
                setModalOpen(true)
              }}
              title={
                item.verified
                  ? `Verified ${item.avatarHandle} · ${item.facePlateCount} face angles${item.hasFullBodyWardrobe ? ' + wardrobe' : ''} · voice & consent logged${item.consentVerifiedAt ? ` (${item.consentVerifiedAt.slice(0, 10)})` : ''} — Click to manage or delete biometrics`
                  : `${item.avatarHandle || item.name}: ${item.facePlateCount}/3 face angles · click to complete QR verification`
              }
              className={cn(
                'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                item.verified
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20'
              )}
            >
              {item.front0DegUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.front0DegUrl}
                  alt={item.name}
                  className="h-6 w-6 rounded-full object-cover border border-slate-600 shrink-0"
                />
              ) : (
                <AtSign className="h-4 w-4 text-cyan-400 shrink-0" />
              )}
              <div className="leading-tight">
                <div className="flex items-center gap-1 font-semibold">
                  <span className="font-mono text-[11px]">
                    {item.avatarHandle || `@${item.name.toLowerCase().replace(/\s+/g, '_')}`}
                  </span>
                  {item.verified ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  )}
                </div>
                <div className="text-[10px] text-slate-300/80">
                  {item.facePlateCount}/3 angles
                  {item.hasFullBodyWardrobe ? ' · wardrobe' : ''}
                  {item.hasVoiceClone ? ' · voice' : ''}
                  {item.verified ? ' · consent ✓' : ' · pending'}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {projectId && (
        <HostEnrollmentQrModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          projectId={projectId}
          characterId={selectedChar?.id}
          characterName={selectedChar?.name}
          initialHandle={selectedChar?.handle}
          locale={locale}
          onVerifiedOrDeleted={loadSharedHandles}
        />
      )}
    </div>
  )
}

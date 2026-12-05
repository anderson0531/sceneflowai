'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

type Props = {
  open: boolean
  title: string
  href: string
  onClose: () => void
  closeLabel?: string
}

export function PipelineReviewDialog({
  open,
  title,
  href,
  onClose,
  closeLabel = 'Close',
}: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open || !href || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="pointer-events-auto fixed inset-0 z-[70] flex flex-col bg-black"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-slate-950 px-3 sm:px-4">
        <span className="min-w-0 truncate text-xs sm:text-sm font-medium text-slate-200">
          {title}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-white hover:bg-white/20 transition cursor-pointer"
          aria-label={closeLabel}
        >
          <X className="h-4 w-4" aria-hidden />
          <span>{closeLabel}</span>
        </button>
      </div>
      <div className="min-h-0 flex-1 w-full">
        <iframe
          key={href}
          src={href}
          title={title}
          className="h-full w-full border-0 bg-black"
        />
      </div>
    </div>,
    document.body
  )
}

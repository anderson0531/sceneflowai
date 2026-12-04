'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, X } from 'lucide-react'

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
      className="pointer-events-auto fixed inset-0 z-[70] bg-black"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <iframe
        key={href}
        src={href}
        title={title}
        className="h-full w-full border-0 bg-black"
      />
      <div className="absolute end-3 top-3 z-10 flex items-center gap-2">
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-3 py-1.5 text-xs font-medium text-white shadow-lg hover:bg-black"
        >
          <span>Open Live Link</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full border border-white/20 bg-black/75 p-2 text-white shadow-lg hover:bg-black cursor-pointer"
          aria-label={closeLabel}
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>,
    document.body
  )
}

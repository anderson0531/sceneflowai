'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, MapPin, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  searchWalkthroughCatalog,
  type WalkthroughSearchHit,
} from '@/config/walkthrough/catalog'

const QUICK_SEARCH_CHIPS = [
  'lip-sync',
  'BYOK',
  'white-label',
  'Kanban',
  'Resonance',
  'QR card',
  'Fountain',
  'quarantine',
  'Production Agent',
] as const

export interface GlobalControlSearchModalProps {
  open: boolean
  initialQuery?: string
  onClose: () => void
  onSelectHit: (hit: WalkthroughSearchHit) => void
}

export function GlobalControlSearchModal({
  open,
  initialQuery = '',
  onClose,
  onSelectHit,
}: GlobalControlSearchModalProps) {
  const [query, setQuery] = useState(initialQuery)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery(initialQuery)
    setActiveIndex(0)
    window.setTimeout(() => inputRef.current?.focus(), 20)
  }, [open, initialQuery])

  const hits = useMemo(() => searchWalkthroughCatalog(query, 20), [query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((cur) => (hits.length ? (cur + 1) % hits.length : 0))
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((cur) => (hits.length ? (cur - 1 + hits.length) % hits.length : 0))
        return
      }
      if (event.key === 'Enter' && hits[activeIndex]) {
        event.preventDefault()
        onSelectHit(hits[activeIndex])
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, hits, activeIndex, onClose, onSelectHit])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search SceneFlow controls"
      className="fixed inset-0 z-[120] flex items-start justify-center bg-slate-950/80 px-4 pt-[10vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any screen, tool, or control (e.g. lip-sync, Kanban, BYOK, QR card)..."
            className="w-full bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Results or Quick Chips */}
        <div className="max-h-[60vh] overflow-y-auto p-3">
          {!query.trim() ? (
            <div className="space-y-3 p-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Popular Control Lookups
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_SEARCH_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setQuery(chip)}
                    className="rounded-lg border border-slate-700/80 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Tip: Use ↑ / ↓ and Enter to jump straight to any annotated control across all 7 studio screens.
              </p>
            </div>
          ) : hits.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-300">
                No controls matched &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Try searching for a workflow term like audio, keyframes, continuity, kanban, or YouTube.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {hits.map((hit, idx) => {
                const isSelected = idx === activeIndex
                return (
                  <li key={`${hit.screenId}-${hit.subScreenId}-${hit.hotspot.id}`}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onSelectHit(hit)
                        onClose()
                      }}
                      className={cn(
                        'flex w-full items-start justify-between gap-3 rounded-xl border p-3 text-left transition-colors cursor-pointer',
                        isSelected
                          ? 'border-cyan-400/50 bg-cyan-500/15'
                          : 'border-transparent bg-slate-950/50 hover:border-slate-800 hover:bg-slate-800/60'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                          <span className="text-cyan-300">{hit.screenTitle}</span>
                          <span className="text-slate-600">/</span>
                          <span className="text-slate-400">{hit.subScreenTitle}</span>
                          <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                            <MapPin className="h-2.5 w-2.5" aria-hidden />
                            {hit.hotspot.locationTag}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-white">
                          {hit.hotspot.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">
                          {hit.hotspot.howItWorks}
                        </p>
                      </div>
                      <ArrowRight
                        className={cn(
                          'mt-1 h-4 w-4 shrink-0 transition-transform',
                          isSelected ? 'translate-x-0.5 text-cyan-300' : 'text-slate-600'
                        )}
                        aria-hidden
                      />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

'use client'

import React, { useRef, useState } from 'react'
import type { NormalizedCropRegion } from '@/lib/imagen/masterPlateCrop'

interface MasterPlateCropSelectorProps {
  imageUrl: string
  region: NormalizedCropRegion
  onChange: (region: NormalizedCropRegion) => void
  className?: string
}

const MIN_SELECTION_FRAC = 0.05

/**
 * Interactive drag-to-select crop box overlay for extracting high-resolution
 * continuity reference plates from a 4K / 8K master still.
 */
export function MasterPlateCropSelector({
  imageUrl,
  region,
  onChange,
  className,
}: MasterPlateCropSelectorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null)
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null)

  const getNormalizedPoint = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
    const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
    return { x, y }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const pt = getNormalizedPoint(e.clientX, e.clientY)
    setDragOrigin(pt)
    onChange({
      x: pt.x,
      y: pt.y,
      width: MIN_SELECTION_FRAC,
      height: MIN_SELECTION_FRAC,
    })
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOrigin) return
    const pt = getNormalizedPoint(e.clientX, e.clientY)
    const x = Math.min(dragOrigin.x, pt.x)
    const y = Math.min(dragOrigin.y, pt.y)
    const width = Math.max(MIN_SELECTION_FRAC, Math.abs(pt.x - dragOrigin.x))
    const height = Math.max(MIN_SELECTION_FRAC, Math.abs(pt.y - dragOrigin.y))
    onChange({
      x: Math.min(x, 1 - width),
      y: Math.min(y, 1 - height),
      width: Math.min(width, 1),
      height: Math.min(height, 1),
    })
  }

  const handlePointerUp = () => {
    setDragOrigin(null)
  }

  const estCropW = naturalSize ? Math.round(naturalSize.width * region.width) : null
  const estCropH = naturalSize ? Math.round(naturalSize.height * region.height) : null

  return (
    <div className={className}>
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative w-full bg-black rounded-lg overflow-hidden border border-slate-700 cursor-crosshair select-none touch-none"
      >
        <img
          src={imageUrl}
          alt="Master plate"
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight })
            }
          }}
          className="w-full h-auto block pointer-events-none"
        />

        {/* Dimmed surround + glowing selection box */}
        <div
          className="absolute border-2 border-cyan-400 bg-cyan-400/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.52)] pointer-events-none"
          style={{
            left: `${region.x * 100}%`,
            top: `${region.y * 100}%`,
            width: `${region.width * 100}%`,
            height: `${region.height * 100}%`,
          }}
        >
          <div className="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-cyan-500 text-[10px] font-semibold text-slate-950 whitespace-nowrap">
            {Math.round(region.width * 100)}% × {Math.round(region.height * 100)}%
            {estCropW && estCropH ? ` (${estCropW}×${estCropH}px)` : ''}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
        <span>Drag on the master frame to select the region to zoom &amp; extract.</span>
        {naturalSize && (
          <span className="text-slate-500">
            Source: {naturalSize.width}×{naturalSize.height}px
          </span>
        )}
      </div>
    </div>
  )
}

export default MasterPlateCropSelector

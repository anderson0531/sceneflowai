'use client'

import React from 'react'
import { Compass, Layers, MapPin, ShieldCheck, X } from 'lucide-react'
import {
  formatLocalizedArea,
  getPlayerGlobalExtras,
  isRtlPropertyLanguage,
  type DisplayLocaleUnit,
} from '@/lib/propertyTours/playerI18n'
import type { PropertyFloorPlan, PropertyLanguageCode } from '@/lib/propertyTours/types'

export interface InteractiveFloorPlanOverlayProps {
  open: boolean
  onClose: () => void
  floorPlan: PropertyFloorPlan
  activeRoomId: string
  roomNameMap: Record<string, string>
  onSelectRoom: (roomId: string) => void
  language: PropertyLanguageCode
  displayUnit: DisplayLocaleUnit
  brandColor?: string
}

export function InteractiveFloorPlanOverlay({
  open,
  onClose,
  floorPlan,
  activeRoomId,
  roomNameMap,
  onSelectRoom,
  language,
  displayUnit,
  brandColor = '#06b6d4',
}: InteractiveFloorPlanOverlayProps) {
  if (!open) return null

  const extras = getPlayerGlobalExtras(language)
  const isRtl = isRtlPropertyLanguage(language)
  const nodeById = new Map(floorPlan.rooms.map((r) => [r.roomId, r]))

  return (
    <div
      data-testid="interactive-floorplan-modal"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-2xl border border-white/15 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 shrink-0" style={{ color: brandColor }} />
              <h3 className="truncate text-sm sm:text-base font-bold text-white">
                {extras.floorPlanTitle}
              </h3>
              <span className="hidden sm:inline-flex rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                {floorPlan.levelLabel}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">{extras.floorPlanClickHint}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close floor plan"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {/* Interactive Architectural SVG Blueprint */}
          <div className="relative overflow-hidden rounded-xl border border-cyan-500/25 bg-[#040b18] p-2 sm:p-4">
            <svg
              viewBox="0 0 100 96"
              className="w-full max-h-[54vh] select-none"
              role="img"
              aria-label={extras.floorPlanTitle}
            >
              {/* Subtle architectural grid */}
              <defs>
                <pattern id="fp-grid" width="5" height="5" patternUnits="userSpaceOnUse">
                  <path
                    d="M 5 0 L 0 0 0 5"
                    fill="none"
                    stroke="rgba(148,163,184,0.08)"
                    strokeWidth="0.25"
                  />
                </pattern>
              </defs>
              <rect x="0" y="0" width="100" height="96" fill="url(#fp-grid)" />

              {/* Doorway connections */}
              {floorPlan.connections.map((conn, idx) => {
                const a = nodeById.get(conn.fromRoomId)
                const b = nodeById.get(conn.toRoomId)
                if (!a || !b) return null
                const ax = a.x + a.w / 2
                const ay = a.y + a.h / 2
                const bx = b.x + b.w / 2
                const by = b.y + b.h / 2
                return (
                  <line
                    key={`${conn.fromRoomId}-${conn.toRoomId}-${idx}`}
                    x1={ax}
                    y1={ay}
                    x2={bx}
                    y2={by}
                    stroke="rgba(56, 189, 248, 0.35)"
                    strokeWidth="0.7"
                    strokeDasharray="1.6 1.2"
                  />
                )
              })}

              {/* Clickable Room Polygons */}
              {floorPlan.rooms.map((node) => {
                const isActive = node.roomId === activeRoomId
                const localizedName = roomNameMap[node.roomId] || node.label
                const area = node.approxSqft
                  ? formatLocalizedArea(node.approxSqft, displayUnit)
                  : null
                const cx = node.x + node.w / 2
                const cy = node.y + node.h / 2
                return (
                  <g
                    key={node.roomId}
                    data-testid={`floorplan-room-${node.roomId}`}
                    onClick={() => {
                      onSelectRoom(node.roomId)
                      onClose()
                    }}
                    className="cursor-pointer transition-opacity hover:opacity-95"
                  >
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.w}
                      height={node.h}
                      rx="2"
                      fill={isActive ? 'rgba(6, 182, 212, 0.24)' : 'rgba(15, 23, 42, 0.86)'}
                      stroke={isActive ? brandColor : 'rgba(148, 163, 184, 0.45)'}
                      strokeWidth={isActive ? '0.95' : '0.5'}
                    />
                    {/* Active 360° viewpoint beacon */}
                    {isActive && (
                      <>
                        <circle cx={cx} cy={node.y + 4.8} r="2.6" fill={brandColor} opacity="0.25" />
                        <circle cx={cx} cy={node.y + 4.8} r="1.25" fill={brandColor} />
                      </>
                    )}
                    <text
                      x={cx}
                      y={cy - (area ? 1.0 : -0.8)}
                      textAnchor="middle"
                      fill={isActive ? '#ffffff' : '#e2e8f0'}
                      fontSize="3.1"
                      fontWeight={isActive ? '700' : '600'}
                    >
                      {localizedName.length > 26
                        ? `${localizedName.slice(0, 24)}…`
                        : localizedName}
                    </text>
                    {area && (
                      <text
                        x={cx}
                        y={cy + 3.4}
                        textAnchor="middle"
                        fill={isActive ? '#67e8f9' : '#94a3b8'}
                        fontSize="2.4"
                        fontWeight="500"
                      >
                        ~{area.value} {area.label}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>

          {/* Quick Clickable Room Chips (great on narrow mobile screens) */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {floorPlan.rooms.map((node) => {
              const isActive = node.roomId === activeRoomId
              return (
                <button
                  key={node.roomId}
                  type="button"
                  onClick={() => {
                    onSelectRoom(node.roomId)
                    onClose()
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/15 bg-slate-900 text-slate-300 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {isActive ? (
                    <Compass className="h-3 w-3 text-cyan-300" />
                  ) : (
                    <MapPin className="h-3 w-3 text-slate-400" />
                  )}
                  <span>{roomNameMap[node.roomId] || node.label}</span>
                </button>
              )
            })}
          </div>

          {/* Compliance / Illustrative Schematic Disclosure */}
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-3 py-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{extras.floorPlanIllustrative}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

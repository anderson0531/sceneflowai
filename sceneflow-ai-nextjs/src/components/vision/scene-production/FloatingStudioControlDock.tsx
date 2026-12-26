'use client'

import React from 'react'
import { createPortal } from 'react-dom'

export type PipLayoutMode = 'screen_pip' | 'screen_only' | 'full_cam'
export type PipCorner = 'br' | 'bl' | 'tr' | 'tl'
export type PipBubbleSize = 'sm' | 'md' | 'lg'
export type PipBubbleShape = 'circle' | 'rect'

export interface FloatingStudioControlDockProps {
  /** Target DOM container inside the Document Picture-in-Picture or Popup remote window. */
  container: HTMLElement | null
  captureMode: 'desktop_camera' | 'desktop_screen' | 'desktop_pip'
  isRecording: boolean
  isPaused: boolean
  countdownSec: number | null
  elapsedFormatted: string
  pipLayout: PipLayoutMode
  pipCorner: PipCorner
  displayLabel: string | null
  prompterText: string
  onStartRecording: () => void
  onPauseResume: () => void
  onStopRecording: () => void
  onSetPipLayout: (layout: PipLayoutMode) => void
  onCyclePipCorner: () => void
  onSwitchSharedScreen: () => void
  onFocusSceneFlow: () => void
  onCloseDock: () => void
}

const CORNER_LABELS: Record<PipCorner, string> = {
  br: 'Bottom-Right',
  bl: 'Bottom-Left',
  tr: 'Top-Right',
  tl: 'Top-Left',
}

export const FLOATING_DOCK_STYLES = `
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  html, body { width: 100%; height: 100%; background: #070b14; color: #f1f5f9; overflow: hidden; }
  .sf-dock { display: flex; flex-direction: column; height: 100%; padding: 10px 12px; gap: 8px; }
  .sf-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .sf-badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 0.03em; }
  .sf-badge-rec { background: rgba(220, 38, 38, 0.92); color: #fff; }
  .sf-badge-paused { background: rgba(217, 119, 6, 0.9); color: #fff; }
  .sf-badge-ready { background: rgba(16, 185, 129, 0.16); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.38); }
  .sf-badge-count { background: rgba(6, 182, 212, 0.22); color: #67e8f9; border: 1px solid rgba(6, 182, 212, 0.45); }
  .sf-dot { width: 7px; height: 7px; border-radius: 50%; background: #fff; animation: sfPulse 1.1s infinite; }
  @keyframes sfPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
  .sf-btn { border: 1px solid #334155; background: #0f172a; color: #e2e8f0; border-radius: 8px; padding: 6px 10px; font-size: 11px; font-weight: 600; cursor: pointer; transition: background 0.12s, border-color 0.12s; white-space: nowrap; }
  .sf-btn:hover:not(:disabled) { background: #1e293b; border-color: #475569; }
  .sf-btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .sf-btn-rec { background: #dc2626; border-color: #ef4444; color: #fff; flex: 1; padding: 8px 12px; font-size: 12px; }
  .sf-btn-rec:hover:not(:disabled) { background: #ef4444; }
  .sf-btn-stop { background: #f8fafc; border-color: #ffffff; color: #020617; flex: 1; padding: 8px 12px; font-size: 12px; }
  .sf-btn-stop:hover:not(:disabled) { background: #e2e8f0; }
  .sf-btn-focus { background: rgba(16, 185, 129, 0.15); border-color: rgba(16, 185, 129, 0.45); color: #6ee7b7; }
  .sf-btn-focus:hover { background: rgba(16, 185, 129, 0.25); }
  .sf-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; width: 100%; }
  .sf-btn-active { background: rgba(6, 182, 212, 0.2); border-color: rgba(34, 211, 238, 0.55); color: #cffafe; }
  .sf-meta { font-size: 10px; color: #94a3b8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 190px; }
  .sf-prompter { flex: 1; min-height: 46px; overflow-y: auto; border-radius: 8px; border: 1px solid #1e293b; background: #0b1120; padding: 6px 8px; font-size: 12px; line-height: 1.45; color: #e2e8f0; white-space: pre-line; }
`

/**
 * Portal-rendered Always-On-Top Floating Studio Controller.
 * Floats cleanly above Slides, Figma, Browser Tabs, or any desktop app so creators can
 * start/pause/stop, cut live between Full Cam / Screen+Cam / Screen Only, move the PiP bubble,
 * glance at their script, and jump back to SceneFlow in 1 click.
 */
export function FloatingStudioControlDock({
  container,
  captureMode,
  isRecording,
  isPaused,
  countdownSec,
  elapsedFormatted,
  pipLayout,
  pipCorner,
  displayLabel,
  prompterText,
  onStartRecording,
  onPauseResume,
  onStopRecording,
  onSetPipLayout,
  onCyclePipCorner,
  onSwitchSharedScreen,
  onFocusSceneFlow,
  onCloseDock,
}: FloatingStudioControlDockProps) {
  if (!container) return null

  return createPortal(
    <div className="sf-dock">
      {/* Row 1: Live REC Status + Return to SceneFlow */}
      <div className="sf-row">
        {countdownSec !== null ? (
          <span className="sf-badge sf-badge-count">Starting in {countdownSec}…</span>
        ) : isRecording ? (
          <span className={`sf-badge ${isPaused ? 'sf-badge-paused' : 'sf-badge-rec'}`}>
            {!isPaused && <span className="sf-dot" />}
            <span>{isPaused ? 'PAUSED' : 'REC'}</span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{elapsedFormatted}</span>
          </span>
        ) : (
          <span className="sf-badge sf-badge-ready">● Studio Ready</span>
        )}

        <div style={{ display: 'flex', gap: 5 }}>
          <button
            type="button"
            className="sf-btn sf-btn-focus"
            onClick={onFocusSceneFlow}
            title="Bring the SceneFlow Studio window back to front"
          >
            ↩ SceneFlow
          </button>
          <button
            type="button"
            className="sf-btn"
            onClick={onCloseDock}
            title="Close floating dock"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Row 2: Transport Controls */}
      <div className="sf-row">
        {!isRecording ? (
          <button
            type="button"
            disabled={countdownSec !== null}
            className="sf-btn sf-btn-rec"
            onClick={onStartRecording}
          >
            ● Start Recording
          </button>
        ) : (
          <>
            <button type="button" className="sf-btn" style={{ flex: 1 }} onClick={onPauseResume}>
              {isPaused ? '▶ Resume' : '⏸ Pause'}
            </button>
            <button type="button" className="sf-btn sf-btn-stop" onClick={onStopRecording}>
              ■ Stop ({elapsedFormatted})
            </button>
          </>
        )}
      </div>

      {/* Row 3: Live PiP Multi-Cam Switcher & Corner Position */}
      {captureMode === 'desktop_pip' && (
        <>
          <div className="sf-seg">
            {(
              [
                { id: 'screen_pip', label: 'Screen + Cam' },
                { id: 'screen_only', label: 'Screen Only' },
                { id: 'full_cam', label: 'Full Cam' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`sf-btn ${pipLayout === opt.id ? 'sf-btn-active' : ''}`}
                onClick={() => onSetPipLayout(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="sf-row">
            <span className="sf-meta" title={displayLabel || 'Shared Screen'}>
              {displayLabel ? `Share: ${displayLabel}` : 'Screen + PiP Active'}
            </span>
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                type="button"
                className="sf-btn"
                onClick={onCyclePipCorner}
                title="Move camera bubble to next corner"
              >
                Cam: {CORNER_LABELS[pipCorner]}
              </button>
              <button
                type="button"
                disabled={isRecording}
                className="sf-btn"
                onClick={onSwitchSharedScreen}
                title="Choose a different screen or app window"
              >
                Switch Screen
              </button>
            </div>
          </div>
        </>
      )}

      {/* Row 3 (Screen-Only Mode): Active Share + Switch Screen */}
      {captureMode === 'desktop_screen' && (
        <div className="sf-row">
          <span className="sf-meta" title={displayLabel || 'Shared Screen'}>
            {displayLabel ? `Sharing: ${displayLabel}` : 'Screen Capture Active'}
          </span>
          <button
            type="button"
            disabled={isRecording}
            className="sf-btn"
            onClick={onSwitchSharedScreen}
          >
            Switch Screen
          </button>
        </div>
      )}

      {/* Row 4: Compact Script / Teleprompter Reference */}
      {prompterText.trim() ? (
        <div className="sf-prompter">{prompterText.trim()}</div>
      ) : null}
    </div>,
    container
  )
}

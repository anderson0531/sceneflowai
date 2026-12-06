'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  directedBeatOptionsFromScene,
  type DirectedLocationBeatOption,
} from './DirectedLocationVersionDialog'
import type { PropVersionAppliesFrom } from '@/types/visionReferences'

export interface DirectedPropVersionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  propName: string
  /** Available starting beats/scenes (typically scenes where this prop appears, or all scenes). */
  beats: DirectedLocationBeatOption[]
  isSubmitting?: boolean
  onConfirm: (payload: {
    name: string
    stateNotes: string
    appliesFrom?: PropVersionAppliesFrom
    sceneNumbers?: number[]
  }) => void | Promise<void>
}

export function buildPropBeatOptionsFromScenes(
  scenes: Array<Record<string, unknown>>,
  preferredSceneNumbers?: number[]
): DirectedLocationBeatOption[] {
  const preferredSet =
    preferredSceneNumbers && preferredSceneNumbers.length > 0
      ? new Set(preferredSceneNumbers)
      : null

  const source = scenes
    .map((scene, idx) => {
      const rawNum = Number(
        (scene as { sceneNumber?: unknown; scene_number?: unknown }).sceneNumber ??
          (scene as { scene_number?: unknown }).scene_number ??
          idx + 1
      )
      const sceneNumber = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : idx + 1
      return { scene, sceneNumber }
    })
    .filter(({ sceneNumber }) => !preferredSet || preferredSet.has(sceneNumber))

  const rows = source.length > 0 ? source : scenes.map((scene, idx) => ({ scene, sceneNumber: idx + 1 }))

  const options: DirectedLocationBeatOption[] = []
  for (const { scene, sceneNumber } of rows) {
    const beatOpts = directedBeatOptionsFromScene(scene, sceneNumber)
    if (beatOpts.length > 0) {
      for (const opt of beatOpts) {
        options.push({
          ...opt,
          label: `Scene ${sceneNumber} · ${opt.label}`,
        })
      }
    } else {
      const heading =
        typeof (scene as { heading?: unknown }).heading === 'string'
          ? String((scene as { heading?: unknown }).heading)
          : typeof ((scene as { heading?: { text?: unknown } }).heading?.text) === 'string'
            ? String((scene as { heading?: { text?: unknown } }).heading?.text)
            : ''
      const shortHeading = heading.length > 44 ? `${heading.slice(0, 41)}…` : heading
      options.push({
        sceneNumber,
        beatIndex: 0,
        label: shortHeading ? `Scene ${sceneNumber} — ${shortHeading}` : `Scene ${sceneNumber}`,
      })
    }
  }
  return options
}

function beatOptionKey(beat: DirectedLocationBeatOption): string {
  return `${beat.sceneNumber}:${beat.beatIndex}:${beat.beatId ?? ''}`
}

export function DirectedPropVersionDialog({
  open,
  onOpenChange,
  propName,
  beats,
  isSubmitting = false,
  onConfirm,
}: DirectedPropVersionDialogProps) {
  const [name, setName] = useState('')
  const [stateNotes, setStateNotes] = useState('')
  const [selectedBeatKey, setSelectedBeatKey] = useState('')

  useEffect(() => {
    if (!open) return
    setName('')
    setStateNotes('')
    const first = beats[0]
    setSelectedBeatKey(first ? beatOptionKey(first) : '')
  }, [open, beats])

  const selectedBeat = useMemo(
    () => beats.find((beat) => beatOptionKey(beat) === selectedBeatKey) ?? beats[0],
    [beats, selectedBeatKey]
  )

  const canSubmit = name.trim().length > 0 && stateNotes.trim().length > 0 && !isSubmitting

  const handleConfirm = () => {
    if (!canSubmit) return
    const appliesFrom: PropVersionAppliesFrom | undefined = selectedBeat
      ? {
          sceneNumber: selectedBeat.sceneNumber,
          beatIndex: selectedBeat.beatIndex,
          beatId: selectedBeat.beatId,
        }
      : undefined
    void onConfirm({
      name: name.trim(),
      stateNotes: stateNotes.trim(),
      appliesFrom,
      sceneNumbers: selectedBeat ? [selectedBeat.sceneNumber] : undefined,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-gray-900 border-gray-700 text-gray-100">
        <DialogHeader>
          <DialogTitle>Add Prop Variation</DialogTitle>
          <DialogDescription className="text-gray-400">
            Track a lasting visual change to <span className="text-gray-200 font-medium">{propName}</span>.
            Later scenes automatically stay consistent with this state until another variation begins.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="space-y-1">
            <p className="text-[11px] font-medium text-slate-300">Variation Name</p>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Cracked Lens, Open & Glowing, Charred Casing"
              disabled={isSubmitting}
              className="h-8 text-xs bg-slate-800 border-slate-600"
            />
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-slate-300">Visible Physical Change</p>
            <Textarea
              value={stateNotes}
              onChange={(event) => setStateNotes(event.target.value)}
              placeholder="Describe only what visibly changed on the prop itself (e.g. hairline crack across upper glass face, brass latch bent open, faint amber glow from inside)."
              disabled={isSubmitting}
              className="min-h-[80px] text-xs bg-slate-800 border-slate-600"
            />
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-medium text-slate-300">Applies From</p>
            {beats.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                No scene beats found yet — this variation will still be saved and can be generated from the Base prop still.
              </p>
            ) : (
              <Select
                value={selectedBeat ? beatOptionKey(selectedBeat) : undefined}
                onValueChange={setSelectedBeatKey}
                disabled={isSubmitting}
              >
                <SelectTrigger className="h-8 text-xs bg-slate-800 border-slate-600">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {beats.map((beat) => (
                    <SelectItem key={beatOptionKey(beat)} value={beatOptionKey(beat)}>
                      {beat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirm}
            disabled={!canSubmit}
            className="bg-cyan-600 hover:bg-cyan-500 text-white"
          >
            {isSubmitting ? 'Adding…' : 'Add Variation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

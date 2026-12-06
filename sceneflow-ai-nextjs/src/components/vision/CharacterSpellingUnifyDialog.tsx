'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  GitMerge,
  Loader2,
  Mic,
  Sparkles,
  User,
  Wand2,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/Input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'
import {
  detectCharacterSpellingIssues,
  type CharacterSpellingAudit,
  type CharacterSpellingGroup,
  type CharacterSpellingMatchReason,
  type CharacterSpellingUnification,
  type CharacterSpellingVariant,
} from '@/lib/character/characterSpellingUnifier'

export interface CharacterSpellingUnifyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  characters: any[]
  scenes: any[]
  /** Optional pre-computed audit to avoid re-scanning on render. */
  audit?: CharacterSpellingAudit
  onApplyUnifications: (unifications: CharacterSpellingUnification[]) => void | Promise<void>
}

const REASON_LABELS: Record<CharacterSpellingMatchReason, string> = {
  short_name_or_alias: 'Short name / alias',
  case_or_format: 'Casing / format',
  close_spelling: 'Close spelling',
  duplicate_card: 'Duplicate cast card',
}

function formatSceneList(sceneNumbers: number[]): string {
  if (sceneNumbers.length === 0) return 'Cast library only'
  if (sceneNumbers.length <= 5) {
    return `${sceneNumbers.length === 1 ? 'Scene' : 'Scenes'} ${sceneNumbers.join(', ')}`
  }
  return `Scenes ${sceneNumbers.slice(0, 4).join(', ')} +${sceneNumbers.length - 4} more`
}

function VariantAvatar({
  variant,
  characters,
}: {
  variant: CharacterSpellingVariant
  characters: any[]
}) {
  const char = variant.characterIds[0]
    ? characters.find((c) => String(c.id) === variant.characterIds[0])
    : undefined
  const imgUrl = char?.referenceImage || char?.imageUrl
  if (imgUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imgUrl}
        alt=""
        className="h-8 w-8 shrink-0 rounded-full object-cover border border-border"
      />
    )
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground border border-border">
      <User className="h-4 w-4" />
    </div>
  )
}

export function CharacterSpellingUnifyDialog({
  open,
  onOpenChange,
  characters,
  scenes,
  audit: providedAudit,
  onApplyUnifications,
}: CharacterSpellingUnifyDialogProps) {
  const audit = useMemo(
    () => providedAudit ?? detectCharacterSpellingIssues(characters, scenes),
    [providedAudit, characters, scenes]
  )

  const [activeTab, setActiveTab] = useState<'detected' | 'manual'>('detected')
  const [busy, setBusy] = useState(false)
  const [replaceInProse, setReplaceInProse] = useState(true)

  // Per-group selected target spelling & excluded variants
  const [targetByGroup, setTargetByGroup] = useState<Record<string, string>>({})
  const [excludedByGroup, setExcludedByGroup] = useState<Record<string, Record<string, boolean>>>({})

  // Manual quick-replace state
  const [manualFromNames, setManualFromNames] = useState<string[]>([])
  const [manualTargetCharId, setManualTargetCharId] = useState<string>('')
  const [manualCustomTargetName, setManualCustomTargetName] = useState<string>('')

  const castLibraryOptions = useMemo(
    () =>
      (characters || []).filter(
        (c) => c && c.type !== 'narrator' && c.type !== 'description' && typeof c.name === 'string' && c.name.trim()
      ),
    [characters]
  )

  // Reset defaults when opening or when audit groups change
  useEffect(() => {
    if (!open) return
    setActiveTab(audit.groups.length > 0 ? 'detected' : 'manual')
    setTargetByGroup((prev) => {
      const next: Record<string, string> = {}
      for (const group of audit.groups) {
        const existing = prev[group.groupKey]
        next[group.groupKey] =
          existing && group.variants.some((v) => v.rawName === existing)
            ? existing
            : group.variants[0]?.rawName ?? group.recommendedCanonicalName
      }
      return next
    })
    setExcludedByGroup({})
  }, [open, audit.groups])

  const buildUnificationForGroup = (
    group: CharacterSpellingGroup
  ): CharacterSpellingUnification | null => {
    const selectedRawName =
      targetByGroup[group.groupKey] ?? group.variants[0]?.rawName ?? group.recommendedCanonicalName
    const selectedVariant =
      group.variants.find((v) => v.rawName === selectedRawName) ?? group.variants[0]
    const excluded = excludedByGroup[group.groupKey] ?? {}

    const targetName =
      selectedRawName === selectedRawName.toUpperCase() && selectedRawName !== selectedRawName.toLowerCase()
        ? selectedVariant?.canonicalName || group.recommendedCanonicalName
        : selectedRawName
    const targetCharacterId =
      selectedVariant?.characterIds[0] ?? group.recommendedPrimaryCharId

    const variantsToReplace = group.variants.filter(
      (v) => v.rawName !== targetName && !excluded[v.rawName]
    )
    const mergeCharacterIds = group.variants
      .filter((v) => !excluded[v.rawName])
      .flatMap((v) => v.characterIds)
      .filter((id) => id !== targetCharacterId)

    if (variantsToReplace.length === 0 && mergeCharacterIds.length === 0) {
      return null
    }

    return {
      targetName,
      targetCharacterId,
      variantNames: variantsToReplace.map((v) => v.rawName),
      mergeCharacterIds,
      replaceInActionText: replaceInProse,
    }
  }

  const runApply = async (unifications: CharacterSpellingUnification[]) => {
    if (unifications.length === 0) return
    setBusy(true)
    try {
      await onApplyUnifications(unifications)
    } finally {
      setBusy(false)
    }
  }

  const handleFixAll = async () => {
    const unifications = audit.groups
      .map(buildUnificationForGroup)
      .filter((u): u is CharacterSpellingUnification => Boolean(u))
    if (unifications.length === 0) return
    await runApply(unifications)
    onOpenChange(false)
  }

  const handleFixGroup = async (group: CharacterSpellingGroup) => {
    const unification = buildUnificationForGroup(group)
    if (!unification) return
    await runApply([unification])
  }

  const handleManualApply = async () => {
    const selectedChar = manualTargetCharId
      ? castLibraryOptions.find((c) => String(c.id) === manualTargetCharId)
      : undefined
    const targetName = (manualCustomTargetName.trim() || selectedChar?.name || '').trim()
    if (!targetName || manualFromNames.length === 0) return

    const mergeCharacterIds = audit.allObservedNames
      .filter((v) => manualFromNames.includes(v.rawName))
      .flatMap((v) => v.characterIds)
      .filter((id) => id !== String(selectedChar?.id ?? ''))

    await runApply([
      {
        targetName,
        targetCharacterId: selectedChar?.id ? String(selectedChar.id) : undefined,
        variantNames: manualFromNames.filter((n) => n !== targetName),
        mergeCharacterIds,
        replaceInActionText: replaceInProse,
      },
    ])
    setManualFromNames([])
    setManualCustomTargetName('')
  }

  const toggleManualVariant = (rawName: string) => {
    setManualFromNames((prev) =>
      prev.includes(rawName) ? prev.filter((n) => n !== rawName) : [...prev, rawName]
    )
  }

  const selectedManualTargetName =
    manualCustomTargetName.trim() ||
    (manualTargetCharId
      ? castLibraryOptions.find((c) => String(c.id) === manualTargetCharId)?.name || ''
      : '')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="character-spelling-unify-dialog"
        className="flex max-h-[85vh] max-w-2xl flex-col gap-0 overflow-hidden p-0"
      >
        <DialogHeader className="shrink-0 space-y-1.5 border-b px-6 py-4 text-left">
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="flex items-center gap-2">
              <GitMerge className="h-4 w-4 text-cyan-400" />
              Unify Character Spellings
            </DialogTitle>
            {audit.groups.length > 0 && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300 border border-amber-500/30">
                {audit.groups.length} {audit.groups.length === 1 ? 'character' : 'characters'} with variants
              </span>
            )}
          </div>
          <DialogDescription>
            Standardize mismatched character spellings (e.g. &ldquo;Marcus Thorne&rdquo; vs
            &ldquo;MARCUS&rdquo;) across every scene, dialogue line, beat, audio track, and Cast
            Library card in one click.
          </DialogDescription>
        </DialogHeader>

        {/* Tabs + Prose Toggle Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b bg-muted/20 px-6 py-2.5">
          <div className="flex items-center gap-1 rounded-md bg-muted/60 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('detected')}
              className={cn(
                'rounded px-3 py-1 text-xs font-medium transition-colors',
                activeTab === 'detected'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Detected ({audit.groups.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={cn(
                'rounded px-3 py-1 text-xs font-medium transition-colors',
                activeTab === 'manual'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Manual Replace ({audit.allObservedNames.length})
            </button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
            <input
              type="checkbox"
              checked={replaceInProse}
              onChange={(e) => setReplaceInProse(e.target.checked)}
              disabled={busy}
              className="h-3.5 w-3.5 rounded border-border accent-cyan-500"
            />
            Also fix spellings in scene action text
          </label>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {activeTab === 'detected' ? (
            audit.groups.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-10 text-center">
                <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-400" />
                <p className="text-sm font-medium text-foreground">
                  No character spelling mismatches detected
                </p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  All scenes and Cast Library cards look consistent. Need to merge a nickname or
                  custom spelling manually?
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setActiveTab('manual')}
                >
                  <Wand2 className="mr-1.5 h-3.5 w-3.5" />
                  Open Manual Replace
                </Button>
              </div>
            ) : (
              <>
                {audit.groups.length > 1 && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="h-4 w-4 shrink-0 text-cyan-400" />
                      <p className="text-xs text-foreground">
                        Fix all <span className="font-semibold">{audit.groups.length}</span>{' '}
                        detected character spelling groups across your script at once.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleFixAll()}
                      className="shrink-0 bg-cyan-600 hover:bg-cyan-500 text-white"
                    >
                      {busy ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <GitMerge className="mr-1.5 h-3.5 w-3.5" />
                      )}
                      Fix All ({audit.groups.length})
                    </Button>
                  </div>
                )}

                {audit.groups.map((group) => {
                  const selectedRaw =
                    targetByGroup[group.groupKey] ??
                    group.variants[0]?.rawName ??
                    group.recommendedCanonicalName
                  const excluded = excludedByGroup[group.groupKey] ?? {}
                  const activeReplaceCount = group.variants.filter(
                    (v) => v.rawName !== selectedRaw && !excluded[v.rawName]
                  ).length
                  const canApplyGroup =
                    activeReplaceCount > 0 || group.duplicateLibraryCardIds.length > 0

                  return (
                    <section
                      key={group.groupKey}
                      data-testid="character-spelling-group"
                      className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                          <h3 className="text-sm font-semibold text-foreground truncate">
                            {group.recommendedCanonicalName}
                          </h3>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {REASON_LABELS[group.matchReason]}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {formatSceneList(group.affectedSceneNumbers)}
                        </span>
                      </div>

                      <RadioGroup
                        value={selectedRaw}
                        onValueChange={(value) =>
                          setTargetByGroup((prev) => ({ ...prev, [group.groupKey]: value }))
                        }
                        disabled={busy}
                        className="gap-2"
                      >
                        {group.variants.map((variant) => {
                          const isKeep = variant.rawName === selectedRaw
                          const isExcluded = Boolean(excluded[variant.rawName])
                          return (
                            <div
                              key={variant.rawName}
                              className={cn(
                                'flex items-center gap-3 rounded-md border bg-background px-3 py-2',
                                isKeep
                                  ? 'border-cyan-500/50 bg-cyan-500/5'
                                  : isExcluded
                                    ? 'border-border/50 opacity-50'
                                    : 'border-border'
                              )}
                            >
                              <RadioGroupItem
                                value={variant.rawName}
                                id={`char-keep-${group.groupKey}-${variant.rawName}`}
                              />
                              <VariantAvatar variant={variant} characters={characters} />
                              <Label
                                htmlFor={`char-keep-${group.groupKey}-${variant.rawName}`}
                                className="min-w-0 flex-1 cursor-pointer font-normal"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-medium text-foreground">
                                    {variant.rawName}
                                  </span>
                                  {isKeep && (
                                    <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                                      Keep
                                    </span>
                                  )}
                                  {variant.isLibraryCard && (
                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                      Cast card
                                    </span>
                                  )}
                                  {variant.hasVoice && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                      <Mic className="h-2.5 w-2.5" /> Voice
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                  {formatSceneList(variant.sceneNumbers)}
                                  {variant.dialogueCount > 0
                                    ? ` · ${variant.dialogueCount} dialogue ${variant.dialogueCount === 1 ? 'line' : 'lines'}`
                                    : ''}
                                  {variant.sceneCastCount > 0
                                    ? ` · ${variant.sceneCastCount} scene/shot ${variant.sceneCastCount === 1 ? 'tag' : 'tags'}`
                                    : ''}
                                </p>
                              </Label>

                              {!isKeep && (
                                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground select-none">
                                  <input
                                    type="checkbox"
                                    checked={!isExcluded}
                                    disabled={busy}
                                    onChange={(e) => {
                                      const include = e.target.checked
                                      setExcludedByGroup((prev) => ({
                                        ...prev,
                                        [group.groupKey]: {
                                          ...(prev[group.groupKey] ?? {}),
                                          [variant.rawName]: !include,
                                        },
                                      }))
                                    }}
                                    className="h-3.5 w-3.5 rounded border-border accent-cyan-500"
                                  />
                                  Replace
                                </label>
                              )}
                            </div>
                          )
                        })}
                      </RadioGroup>

                      <div className="flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy || !canApplyGroup}
                          onClick={() => void handleFixGroup(group)}
                        >
                          {busy ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <GitMerge className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Unify into &ldquo;{selectedRaw}&rdquo;
                        </Button>
                      </div>
                    </section>
                  )
                })}
              </>
            )
          ) : (
            /* Manual Quick Replace Tab */
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  1. Pick variant spelling(s) to replace
                </label>
                {audit.allObservedNames.length === 0 ? (
                  <p className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground text-center">
                    No character names found in scenes or Cast Library yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/20 p-3 max-h-52 overflow-y-auto">
                    {audit.allObservedNames.map((variant) => {
                      const selected = manualFromNames.includes(variant.rawName)
                      return (
                        <button
                          key={variant.rawName}
                          type="button"
                          disabled={busy}
                          onClick={() => toggleManualVariant(variant.rawName)}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                            selected
                              ? 'border-cyan-500 bg-cyan-500/20 text-cyan-200 font-medium'
                              : 'border-border bg-background text-foreground hover:border-cyan-500/40'
                          )}
                        >
                          {selected && <Check className="h-3 w-3 text-cyan-300" />}
                          <span>{variant.rawName}</span>
                          <span className="text-[10px] text-muted-foreground">
                            ({variant.sceneNumbers.length > 0
                              ? `S${variant.sceneNumbers.join(',')}`
                              : 'Cast'})
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    2. Standardize to Cast character
                  </label>
                  <Select
                    value={manualTargetCharId}
                    onValueChange={(value) => {
                      setManualTargetCharId(value)
                      setManualCustomTargetName('')
                    }}
                    disabled={busy}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose target character…" />
                    </SelectTrigger>
                    <SelectContent>
                      {castLibraryOptions.map((char) => (
                        <SelectItem key={String(char.id)} value={String(char.id)}>
                          {char.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Or type exact spelling
                  </label>
                  <Input
                    value={manualCustomTargetName}
                    onChange={(e) => {
                      setManualCustomTargetName(e.target.value)
                      if (e.target.value.trim()) setManualTargetCharId('')
                    }}
                    placeholder="e.g. Marcus Thorne"
                    disabled={busy}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <p className="text-xs text-muted-foreground">
                  {manualFromNames.length > 0 && selectedManualTargetName
                    ? `Will replace ${manualFromNames.map((n) => `"${n}"`).join(', ')} → "${selectedManualTargetName}" across all scenes.`
                    : 'Select one or more spellings above and choose the canonical name.'}
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || manualFromNames.length === 0 || !selectedManualTargetName}
                  onClick={() => void handleManualApply()}
                  className="shrink-0 bg-cyan-600 hover:bg-cyan-500 text-white"
                >
                  {busy ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <GitMerge className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Unify Selected
                </Button>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t px-6 py-3 sm:justify-between">
          <div className="text-xs text-muted-foreground flex items-center">
            Updates dialogue, scene cast tags, shot bindings, audio links, and Cast Library cards.
          </div>
          <div className="flex items-center gap-2">
            {activeTab === 'detected' && audit.groups.length === 1 && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void handleFixAll()}
                className="bg-cyan-600 hover:bg-cyan-500 text-white"
              >
                {busy ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <GitMerge className="mr-1.5 h-3.5 w-3.5" />
                )}
                Fix &amp; Close
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={busy}
            >
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

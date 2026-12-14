/**
 * Script Quality Assurance Utilities
 * 
 * Post-processing validation and consistency checks for generated scripts
 * 
 * @see /SCENEFLOW_AI_DESIGN_DOCUMENT.md for architecture decisions
 */

import { toCanonicalName, generateAliases } from '@/lib/character/canonical'
import { isCinematicBookendScene } from '@/lib/script/cinematicBookends'
import { ensureSceneBeats, applyBeatsToScene, getSceneBeats } from '@/lib/script/beatMigration'
import { dedupeRedundantActionBeats, findRedundantActionBeatIndices } from '@/lib/script/actionBeatDedupe'
import {
  doesSceneRequireEstablishingShot,
  ensureSceneHasEstablishingShot,
  isBeatEstablishingShot,
} from '@/lib/script/establishingShots'
import type { BeatKind, SceneBeat } from '@/lib/script/segmentTypes'
import { MAX_BEATS_PER_SCENE } from '@/lib/script/sceneDecomposition'

export interface QAIssue {
  type: 'error' | 'warning' | 'info'
  category: 'character' | 'dialogue' | 'continuity' | 'formatting'
  sceneIndex?: number
  dialogueIndex?: number
  message: string
  suggestion?: string
  autoFixable?: boolean
}

export interface QAResult {
  valid: boolean
  issues: QAIssue[]
  stats: {
    totalScenes: number
    totalDialogue: number
    charactersFound: string[]
    unmatchedCharacters: string[]
    missingEmotionTags: number
    averageSceneDuration: number
  }
}

interface Character {
  name: string
  id?: string
  aliases?: string[]
}

interface DialogueLine {
  character: string
  line?: string
  text?: string
  characterId?: string
}

interface Scene {
  sceneNumber?: number
  heading?: string
  action?: string
  narration?: string
  dialogue?: DialogueLine[]
  characters?: string[]
  duration?: number
  imageUrl?: string
  cinematicType?: string
  beats?: SceneBeat[]
  blueprintBeatIndex?: number
}

function isSpokenBeatKind(kind: BeatKind): boolean {
  return kind === 'dialogue' || kind === 'narration'
}

function countConsecutiveSpokenBeats(beats: SceneBeat[]): number {
  let maxRun = 0
  let currentRun = 0
  for (const beat of beats) {
    if (isSpokenBeatKind(beat.kind)) {
      currentRun++
      maxRun = Math.max(maxRun, currentRun)
    } else {
      currentRun = 0
    }
  }
  return maxRun
}

/**
 * Flag Blueprint beats that produced far fewer scenes than the decomposition
 * plan asked for. Under-decomposition used to be invisible: the script simply
 * came out short and the storytelling suffered with no signal anywhere.
 */
function checkBlueprintDecomposition(
  scenes: Scene[],
  plannedScenesByBeatIndex: Record<number, number>
): QAIssue[] {
  const issues: QAIssue[] = []
  const producedByBeat = new Map<number, number>()

  for (const scene of scenes) {
    const beatIndex = scene.blueprintBeatIndex
    if (typeof beatIndex !== 'number') continue
    producedByBeat.set(beatIndex, (producedByBeat.get(beatIndex) || 0) + 1)
  }

  for (const [key, planned] of Object.entries(plannedScenesByBeatIndex)) {
    const beatIndex = Number(key)
    if (!Number.isFinite(beatIndex) || planned <= 1) continue
    const produced = producedByBeat.get(beatIndex) || 0
    if (produced >= Math.ceil(planned * 0.6)) continue

    issues.push({
      type: 'warning',
      category: 'continuity',
      message: `Blueprint beat ${beatIndex + 1} produced ${produced} scene(s) but was planned for ${planned}`,
      suggestion:
        'Regenerate the script, or split this beat manually — a Blueprint beat compressed into too few scenes loses story.',
      autoFixable: false,
    })
  }

  return issues
}

/**
 * Run full quality assurance on a script
 */
export function runScriptQA(
  scenes: Scene[],
  approvedCharacters: Character[],
  options?: { plannedScenesByBeatIndex?: Record<number, number> }
): QAResult {
  const issues: QAIssue[] = []
  const charactersFound = new Set<string>()
  const unmatchedCharacters = new Set<string>()
  let totalDialogue = 0
  let missingEmotionTags = 0
  let totalDuration = 0

  // Build character lookup with aliases
  const characterMap = new Map<string, Character>()
  for (const char of approvedCharacters) {
    const canonical = toCanonicalName(char.name)
    characterMap.set(canonical.toLowerCase(), char)
    
    // Add aliases
    const aliases = char.aliases || generateAliases(canonical)
    for (const alias of aliases) {
      characterMap.set(alias.toLowerCase(), char)
    }
  }

  for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
    const scene = scenes[sceneIdx]
    const sceneNum = scene.sceneNumber || sceneIdx + 1

    // Check scene has required fields
    if (!scene.heading) {
      issues.push({
        type: 'warning',
        category: 'formatting',
        sceneIndex: sceneIdx,
        message: `Scene ${sceneNum} is missing a heading/slugline`,
        suggestion: 'Add a heading like "INT. LOCATION - TIME"',
        autoFixable: false
      })
    }

    if (!scene.narration && !scene.action) {
      issues.push({
        type: 'warning',
        category: 'formatting',
        sceneIndex: sceneIdx,
        message: `Scene ${sceneNum} has no narration or action description`,
        suggestion: 'Add descriptive content to the scene',
        autoFixable: false
      })
    }

    // Track duration
    if (scene.duration) {
      totalDuration += scene.duration
    }

    const isBookend = isCinematicBookendScene(scene as Record<string, unknown>)

    // Duration minimum (main content scenes only)
    if (!isBookend && scene.duration != null && scene.duration < 45) {
      issues.push({
        type: 'warning',
        category: 'formatting',
        sceneIndex: sceneIdx,
        message: `Scene ${sceneNum} duration (${scene.duration}s) is below the 45s minimum for main content`,
        suggestion: 'Expand scene content or consolidate with adjacent scenes',
        autoFixable: false,
      })
    }

    // Beat timeline validation
    const beats = Array.isArray(scene.beats) ? scene.beats : []
    if (!isBookend && beats.length === 0) {
      issues.push({
        type: 'error',
        category: 'formatting',
        sceneIndex: sceneIdx,
        message: `Scene ${sceneNum} is missing beats[] — required for storyboard production`,
        suggestion: 'Add an ordered beats array with action, dialogue, and narration beats',
        autoFixable: true,
      })
    }

    if (!isBookend && beats.length > MAX_BEATS_PER_SCENE) {
      issues.push({
        type: 'error',
        category: 'formatting',
        sceneIndex: sceneIdx,
        message: `Scene ${sceneNum} has ${beats.length} beats (max ${MAX_BEATS_PER_SCENE} per scene for production)`,
        suggestion: 'Split this scene into multiple scenes at a natural dramatic break',
        autoFixable: false,
      })
    }

    if (beats.length > 0) {
      const consecutiveSpoken = countConsecutiveSpokenBeats(beats)
      if (consecutiveSpoken >= 3) {
        issues.push({
          type: 'warning',
          category: 'formatting',
          sceneIndex: sceneIdx,
          message: `Scene ${sceneNum} has ${consecutiveSpoken} consecutive spoken beats without an action beat`,
          suggestion: 'Insert action beats between dialogue/narration to drive visual changes',
          autoFixable: false,
        })
      }

      const redundantActionIndices = findRedundantActionBeatIndices(beats)
      if (redundantActionIndices.length > 0) {
        issues.push({
          type: 'warning',
          category: 'formatting',
          sceneIndex: sceneIdx,
          message: `Scene ${sceneNum} has ${redundantActionIndices.length} action beat(s) that restate adjacent spoken/action staging`,
          suggestion:
            'Replace clone action beats with a distinct insert, cutaway, geography shot, or non-speaker reaction — or merge the physical business into the dialogue beat',
          autoFixable: true,
        })
      }

      beats.forEach((beat, beatIdx) => {
        if (beat.kind === 'action' && beat.line?.trim()) {
          issues.push({
            type: 'warning',
            category: 'formatting',
            sceneIndex: sceneIdx,
            message: `Scene ${sceneNum} action beat ${beatIdx + 1} has a spoken line — action beats must use actionDescription only`,
            suggestion: 'Move spoken text to a dialogue or narration beat',
            autoFixable: false,
          })
        }
        if (isSpokenBeatKind(beat.kind) && !beat.line?.trim() && beat.actionDescription?.trim()) {
          issues.push({
            type: 'warning',
            category: 'formatting',
            sceneIndex: sceneIdx,
            message: `Scene ${sceneNum} ${beat.kind} beat ${beatIdx + 1} has actionDescription but no line`,
            suggestion: 'Use actionDescription on action beats; spoken beats need a line field',
            autoFixable: false,
          })
        }
      })
    }

    // Validate dialogue
    if (scene.dialogue && Array.isArray(scene.dialogue)) {
      for (let dlgIdx = 0; dlgIdx < scene.dialogue.length; dlgIdx++) {
        const dlg = scene.dialogue[dlgIdx]
        const dialogueText = dlg.line || dlg.text || ''
        totalDialogue++

        // Character name consistency check
        if (dlg.character) {
          const normalizedName = dlg.character.toLowerCase().trim()
          charactersFound.add(dlg.character)

          if (!characterMap.has(normalizedName)) {
            // Check if it's a close match
            const closeMatch = findCloseMatch(dlg.character, approvedCharacters)
            if (closeMatch) {
              issues.push({
                type: 'warning',
                category: 'character',
                sceneIndex: sceneIdx,
                dialogueIndex: dlgIdx,
                message: `Character "${dlg.character}" may be a variation of "${closeMatch.name}"`,
                suggestion: `Use the approved name: "${closeMatch.name}"`,
                autoFixable: true
              })
            } else {
              unmatchedCharacters.add(dlg.character)
              issues.push({
                type: 'error',
                category: 'character',
                sceneIndex: sceneIdx,
                dialogueIndex: dlgIdx,
                message: `Unknown character "${dlg.character}" not in approved character list`,
                suggestion: 'Add this character to the character list or use an approved character name',
                autoFixable: false
              })
            }
          }
        } else {
          issues.push({
            type: 'error',
            category: 'dialogue',
            sceneIndex: sceneIdx,
            dialogueIndex: dlgIdx,
            message: `Dialogue line ${dlgIdx + 1} in Scene ${sceneNum} has no character attribution`,
            autoFixable: false
          })
        }

        // Emotion tag validation (skip narrator lines)
        const isNarratorLine =
          dlg.character?.toUpperCase() === 'NARRATOR' ||
          (dlg as DialogueLine & { kind?: string }).kind === 'narration'
        if (dialogueText && !isNarratorLine && !hasEmotionTag(dialogueText)) {
          missingEmotionTags++
          issues.push({
            type: 'warning',
            category: 'dialogue',
            sceneIndex: sceneIdx,
            dialogueIndex: dlgIdx,
            message: `Dialogue in Scene ${sceneNum} missing emotion tag: "${dialogueText.substring(0, 50)}..."`,
            suggestion: 'Add emotion tag like [happy], [sad], [neutral] at the start',
            autoFixable: true
          })
        }
      }
    }

    // Scene continuity & establishing shot checks
    const prevScene = sceneIdx > 0 ? scenes[sceneIdx - 1] : null
    if (
      !isBookend &&
      beats.length > 0 &&
      doesSceneRequireEstablishingShot(
        scene as Record<string, unknown>,
        prevScene as Record<string, unknown> | null,
        sceneIdx
      ) &&
      !isBeatEstablishingShot(beats[0], true)
    ) {
      issues.push({
        type: 'warning',
        category: 'continuity',
        sceneIndex: sceneIdx,
        message: `Scene ${sceneNum} enters a new location without an opening establishing shot beat`,
        suggestion:
          'Prepend an opening Wide Establishing Shot action beat at Beat 0 to orient the viewer spatially',
        autoFixable: true,
      })
    } else if (sceneIdx > 0 && prevScene) {
      // Check for abrupt location changes without transition in legacy action text
      const currentLocation = extractLocation(scene.heading)
      const prevLocation = extractLocation(prevScene.heading)

      if (
        currentLocation &&
        prevLocation &&
        currentLocation !== prevLocation &&
        !hasTransitionIndicator(scene.action) &&
        !(beats.length > 0 && isBeatEstablishingShot(beats[0], true))
      ) {
        issues.push({
          type: 'info',
          category: 'continuity',
          sceneIndex: sceneIdx,
          message: `Scene ${sceneNum} changes location from "${prevLocation}" to "${currentLocation}" - consider adding a transition`,
          suggestion: 'Add a transitional phrase or establish the new location clearly',
          autoFixable: false,
        })
      }
    }
  }

  if (options?.plannedScenesByBeatIndex) {
    issues.push(...checkBlueprintDecomposition(scenes, options.plannedScenesByBeatIndex))
  }

  // Calculate stats
  const averageSceneDuration = scenes.length > 0 ? totalDuration / scenes.length : 0

  return {
    valid: issues.filter(i => i.type === 'error').length === 0,
    issues,
    stats: {
      totalScenes: scenes.length,
      totalDialogue,
      charactersFound: Array.from(charactersFound),
      unmatchedCharacters: Array.from(unmatchedCharacters),
      missingEmotionTags,
      averageSceneDuration
    }
  }
}

/**
 * Check if dialogue has an emotion tag
 */
function hasEmotionTag(text: string): boolean {
  // Matches [word] or [word, word] patterns at the start
  return /^\s*\[[^\]]+\]/.test(text)
}

/**
 * Find a close match for a character name
 * Enhanced to detect common AI generation variations:
 * - ALL CAPS versions ("BEN" → "Ben")
 * - Title variations ("Doctor" → "Dr.")
 * - Partial names ("Ben" → "Dr. Ben Anderson")
 * - Case mismatches
 */
function findCloseMatch(name: string, characters: Character[]): Character | null {
  const normalizedInput = toCanonicalName(name).toLowerCase().trim()
  const inputUpper = name.toUpperCase().trim()
  
  for (const char of characters) {
    const canonicalName = toCanonicalName(char.name)
    const canonicalLower = canonicalName.toLowerCase()
    const canonicalUpper = canonicalName.toUpperCase()
    
    // Direct match after normalization
    if (canonicalLower === normalizedInput) {
      return char
    }
    
    // ALL CAPS match (common AI error: "BEN" should match "Ben")
    if (canonicalUpper === inputUpper) {
      return char
    }
    
    // Check if input is a partial match (first name, last name, etc.)
    const nameParts = canonicalLower.split(/\s+/)
    if (nameParts.some(part => part === normalizedInput)) {
      return char
    }
    
    // Check if input matches any part in uppercase
    if (nameParts.some(part => part.toUpperCase() === inputUpper)) {
      return char
    }
    
    // Check if input is contained in the full name or vice versa
    if (canonicalLower.includes(normalizedInput) || normalizedInput.includes(canonicalLower)) {
      return char
    }
    
    // Check aliases (now includes ALL CAPS variants)
    const aliases = char.aliases || generateAliases(char.name)
    if (aliases.some(alias => 
      alias.toLowerCase() === normalizedInput || 
      alias.toUpperCase() === inputUpper
    )) {
      return char
    }
  }
  
  return null
}

/**
 * Extract location from scene heading
 */
function extractLocation(heading?: string): string | null {
  if (!heading) return null
  
  // Match pattern: INT./EXT. LOCATION - TIME
  const match = heading.match(/(?:INT\.|EXT\.)\s+([^-]+)/i)
  return match ? match[1].trim().toLowerCase() : null
}

/**
 * Check if scene action has transition indicator
 */
function hasTransitionIndicator(action?: string): boolean {
  if (!action) return false
  
  const transitionWords = [
    'cut to', 'fade', 'dissolve', 'meanwhile', 'later',
    'arrives', 'enters', 'walking into', 'steps into',
    'transition', 'moves to', 'travels to'
  ]
  
  const lowerAction = action.toLowerCase()
  return transitionWords.some(word => lowerAction.includes(word))
}

/**
 * Auto-fix common issues where possible
 */
export function autoFixScript(
  scenes: Scene[],
  approvedCharacters: Character[],
  qaResult: QAResult
): { scenes: Scene[]; fixedCount: number } {
  let fixedCount = 0
  const fixedScenes = JSON.parse(JSON.stringify(scenes)) as Scene[]

  // Build character lookup
  const characterMap = new Map<string, Character>()
  for (const char of approvedCharacters) {
    const canonical = toCanonicalName(char.name)
    characterMap.set(canonical.toLowerCase(), char)
    const aliases = char.aliases || generateAliases(canonical)
    for (const alias of aliases) {
      characterMap.set(alias.toLowerCase(), char)
    }
  }

  for (const issue of qaResult.issues) {
    if (!issue.autoFixable) continue

    if (issue.category === 'character' && issue.sceneIndex !== undefined && issue.dialogueIndex !== undefined) {
      const scene = fixedScenes[issue.sceneIndex]
      if (scene?.dialogue?.[issue.dialogueIndex]) {
        const dlg = scene.dialogue[issue.dialogueIndex]
        const previousCharacter = dlg.character
        const closeMatch = findCloseMatch(dlg.character, approvedCharacters)
        if (closeMatch) {
          dlg.character = closeMatch.name
          if (closeMatch.id) dlg.characterId = closeMatch.id
          // Keep structured scene.beats[] synchronized with legacy scene.dialogue[]
          if (Array.isArray(scene.beats) && scene.beats.length > 0) {
            let dlgCursor = 0
            for (const beat of scene.beats as Array<Record<string, any>>) {
              if (beat?.kind === 'dialogue') {
                if (
                  dlgCursor === issue.dialogueIndex ||
                  (previousCharacter &&
                    typeof beat.character === 'string' &&
                    beat.character.trim().toLowerCase() === previousCharacter.trim().toLowerCase() &&
                    (beat.line === dlg.line || beat.line === dlg.text))
                ) {
                  beat.character = closeMatch.name
                  if (closeMatch.id) beat.characterId = closeMatch.id
                  if (Array.isArray(beat.beatDirection?.castInFrame) && previousCharacter) {
                    beat.beatDirection.castInFrame = beat.beatDirection.castInFrame.map((name: string) =>
                      typeof name === 'string' &&
                      name.trim().toLowerCase() === previousCharacter.trim().toLowerCase()
                        ? closeMatch.name
                        : name
                    )
                  }
                  if (dlgCursor === issue.dialogueIndex) break
                }
                dlgCursor++
              }
            }
          }
          fixedCount++
        }
      }
    }

    if (
      issue.category === 'formatting' &&
      issue.message.includes('missing beats[]') &&
      issue.sceneIndex !== undefined
    ) {
      const scene = fixedScenes[issue.sceneIndex]
      if (scene) {
        const hydrated = ensureSceneBeats(scene as Record<string, unknown>)
        fixedScenes[issue.sceneIndex] = hydrated as Scene
        if (Array.isArray((hydrated as Scene).beats) && (hydrated as Scene).beats!.length > 0) {
          fixedCount++
        }
      }
    }

    if (
      issue.category === 'formatting' &&
      issue.message.includes('restate adjacent spoken/action staging') &&
      issue.sceneIndex !== undefined
    ) {
      const scene = fixedScenes[issue.sceneIndex]
      if (scene) {
        const before = getSceneBeats(scene as Record<string, unknown>)
        const after = dedupeRedundantActionBeats(before)
        if (after.length !== before.length) {
          fixedScenes[issue.sceneIndex] = applyBeatsToScene(
            scene as Record<string, unknown>,
            after
          ) as Scene
          fixedCount++
        }
      }
    }

    if (
      issue.category === 'continuity' &&
      issue.message.includes('without an opening establishing shot beat') &&
      issue.sceneIndex !== undefined
    ) {
      const scene = fixedScenes[issue.sceneIndex]
      const prevScene = issue.sceneIndex > 0 ? fixedScenes[issue.sceneIndex - 1] : null
      if (scene) {
        const res = ensureSceneHasEstablishingShot(
          scene as Record<string, unknown>,
          prevScene as Record<string, unknown> | null,
          issue.sceneIndex
        )
        if (res.injected || res.tagged) {
          fixedScenes[issue.sceneIndex] = ensureSceneBeats(res.scene) as Scene
          fixedCount++
        }
      }
    }

    if (issue.category === 'dialogue' && issue.message.includes('missing emotion tag')) {
      if (issue.sceneIndex !== undefined && issue.dialogueIndex !== undefined) {
        const scene = fixedScenes[issue.sceneIndex]
        if (scene?.dialogue?.[issue.dialogueIndex]) {
          const dlg = scene.dialogue[issue.dialogueIndex]
          const text = dlg.line || dlg.text || ''
          if (text && !hasEmotionTag(text)) {
            const taggedText = `[neutral] ${text}`
            // Add neutral tag as default
            if (dlg.line) {
              dlg.line = taggedText
            } else if (dlg.text) {
              dlg.text = taggedText
            }
            // Mirror emotion tag onto the matching dialogue beat in scene.beats[]
            if (Array.isArray(scene.beats) && scene.beats.length > 0) {
              let dlgCursor = 0
              for (const beat of scene.beats as Array<Record<string, any>>) {
                if (beat?.kind === 'dialogue') {
                  if (dlgCursor === issue.dialogueIndex) {
                    const beatText = typeof beat.line === 'string' ? beat.line : ''
                    if (beatText && !hasEmotionTag(beatText)) {
                      beat.line = `[neutral] ${beatText}`
                    }
                    break
                  }
                  dlgCursor++
                }
              }
            }
            fixedCount++
          }
        }
      }
    }
  }

  return { scenes: fixedScenes, fixedCount }
}

/**
 * Generate a quality report summary
 */
export function generateQAReport(qaResult: QAResult): string {
  const { valid, issues, stats } = qaResult
  
  const errorCount = issues.filter(i => i.type === 'error').length
  const warningCount = issues.filter(i => i.type === 'warning').length
  const infoCount = issues.filter(i => i.type === 'info').length
  
  const lines = [
    '=== Script Quality Report ===',
    '',
    `Status: ${valid ? '✅ PASSED' : '❌ ISSUES FOUND'}`,
    '',
    '--- Statistics ---',
    `Total Scenes: ${stats.totalScenes}`,
    `Total Dialogue Lines: ${stats.totalDialogue}`,
    `Average Scene Duration: ${stats.averageSceneDuration.toFixed(1)}s`,
    `Characters Found: ${stats.charactersFound.length}`,
    `Missing Emotion Tags: ${stats.missingEmotionTags}`,
    '',
    '--- Issues Summary ---',
    `Errors: ${errorCount}`,
    `Warnings: ${warningCount}`,
    `Info: ${infoCount}`,
  ]
  
  if (stats.unmatchedCharacters.length > 0) {
    lines.push('', '--- Unmatched Characters ---')
    for (const char of stats.unmatchedCharacters) {
      lines.push(`  • ${char}`)
    }
  }
  
  if (issues.length > 0) {
    lines.push('', '--- Detailed Issues ---')
    for (const issue of issues.slice(0, 20)) { // Limit to first 20
      const location = issue.sceneIndex !== undefined 
        ? `Scene ${issue.sceneIndex + 1}${issue.dialogueIndex !== undefined ? `, Line ${issue.dialogueIndex + 1}` : ''}`
        : 'Global'
      lines.push(`  [${issue.type.toUpperCase()}] ${location}: ${issue.message}`)
    }
    if (issues.length > 20) {
      lines.push(`  ... and ${issues.length - 20} more issues`)
    }
  }
  
  return lines.join('\n')
}

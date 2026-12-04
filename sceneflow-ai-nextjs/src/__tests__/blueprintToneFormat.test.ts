import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { resolveBlueprintToneSummary } from '@/lib/blueprint/formatBlueprintTone'

describe('resolveBlueprintToneSummary', () => {
  it('never renders a truncated Art Style title and preserves the full visual_style and palette description', () => {
    const longVisualProse =
      'Anamorphic 35mm rain-slicked industrial noir with copper practicals, tungsten glow, deep obsidian shadows, and handheld kinetic camera tracking through Chicago substations.'
    const summary = resolveBlueprintToneSummary({
      artStyle: longVisualProse,
      visual_style: longVisualProse,
      aspectRatio: '16:9',
      tone: 'Conspiracy Thriller',
      tone_description:
        'Propulsive conspiracy thriller tension fused with razor-sharp gallows wit and breathless urgency.',
      themes: ['Institutional Accountability', 'Human Cost of Progress'],
      mood_references: ['Michael Clayton', 'Chernobyl', 'All the President’s Men'],
      artStyleSpec: {
        title: 'Anamorphic 35mm rain-slicked industrial noir…',
        medium: 'live-action',
        presetId: 'custom',
        stylePrompt: longVisualProse,
        paletteAndLighting: 'Amber sodium vapor contrasted against cold cyan grid telemetry.',
      },
    })

    // Art Style label is clean, never ending in an ellipsis
    expect(summary.artStyleLabel).toBe('Cinematic Live-Action')
    expect(summary.artStyleLabel.endsWith('…')).toBe(false)
    // Full visual description is preserved without truncation
    expect(summary.visualStyleDescription).toBe(longVisualProse)
    expect(summary.paletteAndLighting).toBe(
      'Amber sodium vapor contrasted against cold cyan grid telemetry.'
    )
    // Tone description already includes "conspiracy thriller", so it isn't redundantly duplicated
    expect(summary.toneSummary).toBe(
      'Propulsive conspiracy thriller tension fused with razor-sharp gallows wit and breathless urgency.'
    )
    expect(summary.themes).toEqual(['Institutional Accountability', 'Human Cost of Progress'])
    expect(summary.moodReferences).toEqual([
      'Michael Clayton',
      'Chernobyl',
      'All the President’s Men',
    ])
  })

  it('combines distinct tone tag and tone_description cleanly', () => {
    const summary = resolveBlueprintToneSummary({
      tone: 'High-Stakes Industrial Noir',
      tone_description: 'Razor-sharp gallows wit paired with breathless cat-and-mouse urgency.',
      artStyle: 'photorealistic',
    })
    expect(summary.toneSummary).toBe(
      'High-Stakes Industrial Noir\n\nRazor-sharp gallows wit paired with breathless cat-and-mouse urgency.'
    )
  })

  it('deduplicates identical tone and tone_description strings', () => {
    const summary = resolveBlueprintToneSummary({
      tone: 'Tense nocturnal thriller',
      tone_description: 'Tense nocturnal thriller',
      artStyle: 'photorealistic',
    })
    expect(summary.toneSummary).toBe('Tense nocturnal thriller')
    expect(summary.artStyleLabel).toBe('Cinematic Live-Action')
    expect(summary.visualStyleDescription).toBe('Photorealistic, filmic lighting')
  })

  it('surfaces distinct style alongside visual_style and parses scriptCraft fields', () => {
    const summary = resolveBlueprintToneSummary({
      artStyle: 'cinematic-3d',
      style: 'Neo-noir dieselpunk cinematography',
      visual_style: 'Salt-corroded brass, volumetric harbor fog, bioluminescent highlights.',
      scriptCraft: ['subtext', 'visualFirst'],
      scriptCraftNotes: 'Keep dialogue sparse during infiltration beats.',
    })
    expect(summary.artStyleLabel).toBe('Cinematic 3D / CGI')
    expect(summary.visualStyleDescription).toContain('Salt-corroded brass')
    expect(summary.visualStyleDescription).toContain('Neo-noir dieselpunk cinematography')
    expect(summary.scriptCraftPriorities).toEqual(['subtext', 'visualFirst'])
    expect(summary.scriptCraftNotes).toBe('Keep dialogue sparse during infiltration beats.')
  })

  it('keeps Tone & Script Craft read-only in TreatmentCard so all updates flow through Blueprint Director', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/blueprint/TreatmentCard.tsx'),
      'utf8'
    )
    expect(src).toContain('resolveBlueprintToneSummary')
    expect(src).not.toContain("aria-label={t('fields.scriptCraftNotes')}")
    expect(src).not.toContain('updateTreatmentVariant(v.id, { scriptCraftNotes:')
    expect(src).not.toContain('updateTreatmentVariant(v.id, { scriptCraft:')
  })
})

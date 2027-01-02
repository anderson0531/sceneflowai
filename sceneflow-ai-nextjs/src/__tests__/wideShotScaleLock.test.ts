import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import {
  buildWideShotCameraPhysicsLines,
  buildWideShotVideoStabilityClause,
  EXPLICIT_FLOOR_GROUNDING_LINE,
  formatArchitecturalProportionalLock,
  formatBodyRelativePropAnchor,
  formatMultiCharacterHeightLock,
  isWideOrFullBodyShotType,
  LIGHTING_DIRECTION_HARMONY_LINE,
  parseHeightInches,
  WIDE_IDENTITY_ANTI_ZOOM_GUARDRAIL,
  WIDE_OPENING_FRAME_CAPTION,
} from '@/lib/imagen/proportionalScaleLock'
import {
  DEFAULT_LOCATION_CANONICAL_SCALE,
  formatLocationScaleDescriptor,
  locationScaleClause,
} from '@/lib/imagen/locationScaleClause'
import { formatPropScaleDescriptor, propScaleClause } from '@/lib/imagen/propScaleClause'
import { overlayLocationScaleOnReferenceImages } from '@/lib/vision/locationScaleOverlay'
import {
  assembleStructuredStillPrompt,
  formatProportionalScaleTaskLine,
  stillRefsFromAttachedImages,
} from '@/lib/imagen/structuredStillPrompt'
import { resolveCharacterReferencePair } from '@/lib/character/characterReferenceAssembly'
import { buildLocationBasePrompt } from '@/lib/vision/locationReferencePrompts'
import { resolveShotClipRoute } from '@/lib/video/resolveShotClipRoute'
import {
  buildConsolidatedTakeConfig,
  filterIdentityRefsForStartAnchoredVideo,
} from '@/lib/vision/segmentConfigBuilder'
import { buildOmniVideoReferencePrompt } from '@/lib/gemini/buildOmniVideoReferencePrompt'
import { buildOmniInteractionInput } from '@/lib/gemini/omniVideoInteractions'
import { compileBeatVideoPromptFromDirection } from '@/lib/scene/beatVideoPromptCompiler'
import { buildSegmentEnhancedPrompt } from '@/lib/video/buildSegmentEnhancedPrompt'
import { resolveFrameGenerationContext } from '@/lib/vision/frameGenerationContext'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import type { SceneSegment } from '@/components/vision/scene-production/types'

describe('Layer 1 — Relative Proportional Scale Compiler & Clean Reference Plates', () => {
  it('parses imperial and metric character heights accurately', () => {
    expect(parseHeightInches(`5'10"`)).toBe(70)
    expect(parseHeightInches(`6'2"`)).toBe(74)
    expect(parseHeightInches('6 ft')).toBe(72)
    expect(parseHeightInches('5 feet 4 inches')).toBe(64)
    expect(parseHeightInches('178 cm')).toBe(70)
    expect(parseHeightInches('1.83 m')).toBe(72)
    expect(parseHeightInches('unknown')).toBeNull()
  })

  it('emits relative architectural ratios and frame-height occupancy without right-margin tick text', () => {
    const withDoor = formatArchitecturalProportionalLock({
      scale: { figureHeightFt: 6, doorHeightFt: 7, ceilingHeightFt: 11 },
      hasDoor: true,
      isExterior: false,
      shotType: 'Wide Establishing Shot',
      hasCharacters: true,
    })
    expect(withDoor).toContain('25%–35% of the vertical frame height')
    expect(withDoor).toContain('clears the top of the doorframe (~7ft) by roughly one foot')
    expect(withDoor).toContain('shoulders span roughly half the doorway')
    expect(withDoor).toContain('at least four feet above the door header')

    const clause = locationScaleClause(
      'Hallway with standard wooden doorframe and high 11-foot plaster ceiling',
      'INT. HALLWAY',
      undefined,
      { shotType: 'Wide Establishing Shot' }
    )
    expect(clause).not.toMatch(/right-margin scale ticks|do not draw rulers/i)
    expect(clause).toContain('doorframe')
    expect(clause).toContain('25%–35%')

    const doorless = locationScaleClause('Minimalist stone chamber under a 10-foot ceiling', 'CHAMBER')
    expect(doorless).toContain('never compress ceilings')
    expect(doorless).toContain('invent doors absent from the plate')
    expect(doorless).not.toContain('doorframe')
  })

  it('computes pairwise character-to-character relative height locks', () => {
    const lock = formatMultiCharacterHeightLock([
      { token: 'person [1]', name: 'Marcus', height: `6'2"` },
      { token: 'person [2]', name: 'Elena', height: `5'3"` },
    ])
    expect(lock).toContain('stands a full head taller than')
    expect(lock).toContain('collarbone')

    const closeHeight = formatMultiCharacterHeightLock([
      { token: 'person [1]', name: 'Alex', height: '178 cm' },
      { token: 'person [2]', name: 'Sam', height: '175 cm' },
    ])
    expect(closeHeight).toContain('nearly matching eye level')
  })

  it('enriches prop scale clauses with body-relative landmarks', () => {
    expect(formatBodyRelativePropAnchor('Vintage leather suitcase', 'Suitcase')).toContain('mid-shin')
    expect(formatBodyRelativePropAnchor('Brass floor lamp', 'Floor Lamp')).toContain('head taller')
    expect(formatBodyRelativePropAnchor('Oak side table', 'Side Table')).toContain('waist/hip height')
    expect(formatBodyRelativePropAnchor('Brass storm lantern', 'Lantern')).toContain('palm-to-hand')
    expect(formatPropScaleDescriptor('Vintage suitcase', 'Suitcase', '22 inches')).toContain('mid-shin')
    expect(propScaleClause('Vintage leather suitcase', 'Suitcase')).toContain('mid-shin')
  })

  it('disables the right-margin SVG pixel overlay by default so location reference pixels stay 100% clean', async () => {
    const raw = await sharp({
      create: { width: 640, height: 360, channels: 3, background: { r: 30, g: 140, b: 200 } },
    })
      .jpeg()
      .toBuffer()
    const base64 = raw.toString('base64')
    const out = await overlayLocationScaleOnReferenceImages([
      { name: 'IDENTITY of Elena', role: 'identity', base64Image: base64 },
      { name: 'Location reference 1: HALLWAY', role: 'location', locationName: 'HALLWAY', base64Image: base64 },
    ])
    expect(out[1]?.base64Image).toBe(base64)
  })
})

describe('Layer 2 — Wide-Shot Lens Physics, Deep Focus Planes & Shoe Floor Grounding', () => {
  it('injects rectilinear 24-28mm eye-level lens, deep focus, floor grounding, and lighting integration on wide shots', () => {
    expect(isWideOrFullBodyShotType('Wide Establishing Shot')).toBe(true)
    expect(isWideOrFullBodyShotType('Close-Up')).toBe(false)

    const refs = stillRefsFromAttachedImages({
      selected: [
        { sendIndex: 1, characterName: 'Marcus', refRole: 'identity' },
        { sendIndex: 2, characterName: 'Elena', refRole: 'identity' },
        {
          sendIndex: 3,
          locationName: 'INT. HALLWAY',
          role: 'location',
          promptToken: 'location [1]',
          locationDescription: 'Long hallway with wooden doorframe and 11-foot plaster ceiling',
        },
        {
          sendIndex: 4,
          propName: 'Vintage Suitcase',
          role: 'prop',
          promptToken: 'prop [1]',
          propDescription: 'Scuffed leather vintage suitcase',
        },
      ],
      characterReferences: [
        { name: 'Marcus', promptToken: 'person [1]', height: `6'2"` },
        { name: 'Elena', promptToken: 'person [2]', height: `5'3"` },
      ],
    })

    const prompt = assembleStructuredStillPrompt({
      actionOrStructured:
        'Marcus and Elena stand beside the wooden doorway in INT. HALLWAY with the Vintage Suitcase resting beside her.',
      refs,
      shotType: 'Wide Establishing Shot',
      keepAttachedProps: true,
    })

    expect(prompt).toContain('24mm–28mm rectilinear architectural lens')
    expect(prompt).toContain('eye-level camera at ~5 feet')
    expect(prompt).toContain('deep depth of field')
    expect(prompt).toContain(EXPLICIT_FLOOR_GROUNDING_LINE)
    expect(prompt).toContain(LIGHTING_DIRECTION_HARMONY_LINE)
    expect(prompt).toContain('stands a full head taller than')
    expect(prompt).toContain('25%–35% of the vertical frame height')
    expect(prompt).toContain('mid-shin')
    expect(prompt).not.toMatch(/right-margin scale ticks/i)

    // Verify formatProportionalScaleTaskLine directly
    const scaleLine = formatProportionalScaleTaskLine(refs, { shotType: 'Wide Establishing Shot' })
    expect(scaleLine).toContain('Proportional scale lock:')
  })

  it('honors explicit dramatic camera-angle and shallow-DOF overrides', () => {
    const lowAngleLines = buildWideShotCameraPhysicsLines({
      shotType: 'Wide Shot',
      cameraAngle: 'low-angle shot',
      actionFraming: 'Shallow depth of field looking up at the tower',
    })
    expect(lowAngleLines).toHaveLength(1)
    expect(lowAngleLines[0]).toContain('at the directed camera angle')
    expect(lowAngleLines[0]).not.toContain('eye-level camera')
  })
})

describe('Layer 3 & 4 — Shot-Aware Full-Body Character Refs & Calibrated Location Plates', () => {
  const charWithPipAndFullBody = {
    id: 'c-1',
    name: 'Elena',
    referenceImage: 'https://cdn.example.com/elena-face.jpg',
    wardrobes: [
      {
        id: 'w-1',
        name: 'Trench Coat',
        fullBodyUrl: 'https://cdn.example.com/elena-fullbody.jpg',
        combinedCharacterRefUrl: 'https://cdn.example.com/wardrobes/w-1/combined-fp-123.jpg',
      },
    ],
  }

  it('uses Face-Primary PiP on Close-Ups but switches to discrete identity + full-body on Wide shots', () => {
    const closeUpPair = resolveCharacterReferencePair({
      character: charWithPipAndFullBody,
      includeWardrobeReferenceImages: true,
      includeWardrobeDiptych: true,
      shotType: 'Close-Up',
    })
    expect(closeUpPair.hasStoredCombinedCharacterRef).toBe(true)
    expect(closeUpPair.wardrobeDiptychUrl).toBe('https://cdn.example.com/wardrobes/w-1/combined-fp-123.jpg')
    expect(closeUpPair.hasDualReferences).toBe(false)

    const widePair = resolveCharacterReferencePair({
      character: charWithPipAndFullBody,
      includeWardrobeReferenceImages: true,
      includeWardrobeDiptych: true,
      shotType: 'Wide Establishing Shot',
    })
    expect(widePair.hasStoredCombinedCharacterRef).toBe(false)
    expect(widePair.hasDualReferences).toBe(true)
    expect(widePair.identityUrl).toBe('https://cdn.example.com/elena-face.jpg')
    expect(widePair.wardrobeUrl).toBe('https://cdn.example.com/elena-fullbody.jpg')
  })

  it('includes 24-28mm rectilinear lock and subtle interior scale fixtures in base location prompts', () => {
    const interior = buildLocationBasePrompt('GRAND HALLWAY', 'INT', 'DAY', 'Long plaster hallway')
    expect(interior).toContain('24mm–28mm rectilinear architectural lens')
    expect(interior).toContain('5-foot eye level')
    expect(interior).toContain('standard baseboards')

    const exterior = buildLocationBasePrompt('CLIFFSIDE OVERLOOK', 'EXT', 'SUNSET', 'Ocean cliff')
    expect(exterior).toContain('24mm–28mm rectilinear architectural lens')
    expect(exterior).not.toContain('standard baseboards')
  })
})

describe('Layer 5 & 6 — Option A Two-Stage Wide-Shot Video Lock & Camera Stability', () => {
  it('routes wide shots with an approved Start Still + cast to Option A (REF + Start Still + Identity Refs only)', () => {
    const route = resolveShotClipRoute({
      requestedSourceMethod: 'auto',
      mode: 'standard',
      quality: 'draft',
      shotType: 'Wide Establishing Shot',
      actionText: 'Elena walks down the hallway toward the wooden door.',
      castCount: 1,
      isEstablishingShot: true,
      hasStartFrame: true,
      hasEndFrame: false,
      refCount: 3,
    })

    expect(route.method).toBe('REF')
    expect(route.preferOmni).toBe(true)
    expect(route.archetype).toBe('wide_still_with_identity_refs')
    expect(route.attachStartFrameWithIdentityRefs).toBe(true)
  })

  it('filters out location, prop, and separate wardrobe plates in Option A and attaches Start Still', () => {
    const filtered = filterIdentityRefsForStartAnchoredVideo([
      { url: 'https://cdn.example.com/elena-face.jpg', type: 'character', role: 'identity', name: 'Elena' },
      { url: 'https://cdn.example.com/elena-coat.jpg', type: 'character', role: 'wardrobe', name: 'Coat' },
      { url: 'https://cdn.example.com/hallway.jpg', type: 'style', role: 'location', name: 'Hallway' },
      { url: 'https://cdn.example.com/suitcase.jpg', type: 'style', role: 'prop', name: 'Suitcase' },
    ])
    expect(filtered).toHaveLength(1)
    expect((filtered[0] as { url: string }).url).toBe('https://cdn.example.com/elena-face.jpg')

    const beat: SceneBeat = {
      beatId: 'b-wide-1',
      kind: 'action',
      actionDescription: 'Elena walks slowly across the hallway.',
      beatDirection: {
        shotType: 'Wide Establishing Shot',
        castInFrame: ['Elena'],
        cameraMovement: '',
        generatedBy: 'director',
      },
    }
    const segment: SceneSegment = {
      segmentId: 'seg-wide-1',
      sequenceIndex: 0,
      startTime: 0,
      endTime: 8,
      status: 'DRAFT',
      shotType: 'Wide Establishing Shot',
      isEstablishingShot: true,
      startFrameUrl: 'https://cdn.example.com/wide-still-approved.jpg',
      beatId: 'b-wide-1',
    }

    const config = buildConsolidatedTakeConfig({
      segment,
      allSegments: [segment],
      sceneImageUrl: undefined,
      savedConfig: null,
      guideContext: {
        scene: { heading: 'INT. HALLWAY - DAY', action: 'Elena walks across the hall.' },
        fullScene: { heading: 'INT. HALLWAY - DAY', beats: [beat] },
        projectCharacters: [
          {
            id: 'c-1',
            name: 'Elena',
            referenceImage: 'https://cdn.example.com/elena-face.jpg',
          },
        ],
        locationReferences: [
          {
            id: 'loc-1',
            location: 'INT. HALLWAY',
            imageUrl: 'https://cdn.example.com/hallway.jpg',
          },
        ],
        objectReferences: [
          {
            id: 'prop-1',
            name: 'Suitcase',
            imageUrl: 'https://cdn.example.com/suitcase.jpg',
          },
        ],
      },
      sourceMethod: 'auto',
      generationMode: 'standard',
      quality: 'draft',
    })

    expect(config.mode).toBe('REF')
    expect(config.useBeatFrameAsStart).toBe(true)
    expect(config.startFrameUrl).toBe('https://cdn.example.com/wide-still-approved.jpg')
    expect(config.referenceImages?.length).toBe(1)
    expect((config.referenceImages?.[0] as { role?: string }).role).toBe('identity')
  })

  it('emits scale-locked opening frame caption and face-only anti-zoom guardrail in Omni REF payloads', async () => {
    const text = buildOmniVideoReferencePrompt({
      scenePrompt: 'Elena walks across the hallway.',
      refs: [
        {
          imageUrl: 'https://cdn.example.com/elena-face.jpg',
          name: 'Elena',
          role: 'identity',
          characterName: 'Elena',
          promptToken: 'person [1]',
        },
      ],
      hasOpeningFrame: true,
    })
    expect(text).toContain(WIDE_IDENTITY_ANTI_ZOOM_GUARDRAIL)

    const tinyJpeg = (
      await sharp({
        create: { width: 32, height: 32, channels: 3, background: { r: 100, g: 100, b: 100 } },
      })
        .jpeg()
        .toBuffer()
    ).toString('base64')
    const dataUri = `data:image/jpeg;base64,${tinyJpeg}`

    const parts = await buildOmniInteractionInput('Elena walks slowly across the hallway.', {
      startFrame: dataUri,
      referenceImages: [{ base64Image: tinyJpeg, label: 'The next image is the identity of person [1].' }],
    })
    expect(Array.isArray(parts)).toBe(true)
    const textParts = (parts as Array<{ type: string; text?: string }>)
      .filter((p) => p.type === 'text')
      .map((p) => p.text)
    expect(textParts[0]).toBe(WIDE_OPENING_FRAME_CAPTION)
  })

  it('adds wide-shot tripod / locked-horizon stability guard to compiled wide video prompts and skips kinetic chases', () => {
    const unguided = buildWideShotVideoStabilityClause({
      shotType: 'Wide Establishing Shot',
      cameraMovement: '',
      hasCharacters: true,
    })
    expect(unguided).toContain('locked-off static tripod shot')
    expect(unguided).toContain('feet firmly planted on the floor plane')

    const chaotic = buildWideShotVideoStabilityClause({
      shotType: 'Wide Shot',
      cameraMovement: 'fast orbit crane sweep',
      hasCharacters: true,
    })
    expect(chaotic).toContain('slow, steady linear lateral tracking move')

    const kinetic = buildWideShotVideoStabilityClause({
      shotType: 'Wide Shot',
      cameraMovement: 'fast tracking',
      isKineticAction: true,
    })
    expect(kinetic).toBeUndefined()

    const compiled = compileBeatVideoPromptFromDirection({
      beatId: 'b-stab-1',
      kind: 'action',
      actionDescription: 'Elena crosses the empty foyer and pauses by the door.',
      beatDirection: {
        shotType: 'Wide Establishing Shot',
        castInFrame: ['Elena'],
        generatedBy: 'director',
      },
    })
    expect(compiled.prompt).toContain('Wide-shot stability:')
    expect(compiled.prompt).toContain('locked-off static tripod shot')
    expect(formatLocationScaleDescriptor('Room with 10-foot ceiling', 'ROOM', DEFAULT_LOCATION_CANONICAL_SCALE)).toContain('10-foot ceiling')
  })

  it('propagates height, canonicalScale, and discrete full-body refs through resolveFrameGenerationContext for wide Start Frames', () => {
    const ctx = resolveFrameGenerationContext({
      scene: {
        sceneNumber: 1,
        heading: 'INT. HALLWAY - DAY',
        action: 'Elena walks past the doorway.',
      },
      segment: {
        action: 'Elena walks past the doorway.',
        shotType: 'Wide Establishing Shot',
      },
      projectCharacters: [
        {
          id: 'c-elena',
          name: 'Elena',
          height: `5'6"`,
          referenceImage: 'https://cdn.example.com/elena-face.jpg',
          wardrobes: [
            {
              id: 'w-1',
              name: 'Coat',
              fullBodyUrl: 'https://cdn.example.com/elena-full.jpg',
              headshotUrl: 'https://cdn.example.com/combined-fp-123.jpg',
            },
          ],
        },
      ],
      objectReferences: [],
      locationReferences: [
        {
          id: 'loc-1',
          location: 'INT. HALLWAY',
          imageUrl: 'https://cdn.example.com/hallway.jpg',
          description: 'Long wooden hallway with doorways and 11-foot ceiling.',
          sceneNumbers: [1],
          canonicalScale: { figureHeightFt: 6, doorHeightFt: 7, ceilingHeightFt: 11 },
        },
      ],
    })

    expect(ctx.charactersPayload).toHaveLength(1)
    expect(ctx.charactersPayload[0]?.height).toBe(`5'6"`)
    expect(ctx.charactersPayload[0]?.hasDualReferences).toBe(true)
    expect(ctx.charactersPayload[0]?.referenceUrl).toBe('https://cdn.example.com/elena-face.jpg')
    expect(ctx.charactersPayload[0]?.wardrobeReferenceUrl).toBe('https://cdn.example.com/elena-full.jpg')
    expect(ctx.locationRefsForApi[0]?.canonicalScale?.ceilingHeightFt).toBe(11)
  })

  it('injects anti-zoom guardrail and wide-shot stability in buildSegmentEnhancedPrompt when Option A hasOpeningFrame is active', () => {
    const built = buildSegmentEnhancedPrompt({
      prompt: 'Elena crosses the hallway and reaches for the door handle.',
      method: 'REF',
      hasOpeningFrame: true,
      referenceImages: [
        {
          url: 'https://cdn.example.com/elena-face.jpg',
          type: 'character',
          role: 'identity',
          characterName: 'Elena',
          name: 'Elena',
        },
      ],
    })
    expect(built.enhancedPrompt).toContain(WIDE_IDENTITY_ANTI_ZOOM_GUARDRAIL)
    expect(built.enhancedPrompt).toContain('Wide-shot stability:')
    expect(built.enhancedPrompt).toContain('feet firmly planted on the floor plane')
  })
})

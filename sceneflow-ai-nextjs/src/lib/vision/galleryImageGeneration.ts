/** Options passed on manual Pre-Vis gallery generate calls (not Express). */
export const GALLERY_MANUAL_GENERATE_OPTS = {
  generationMode: 'default' as const,
  /** Discrete dual slots by default: 1:1 face-cropped identity portrait + full-body wardrobe. */
  includeWardrobeReferenceImages: true,
  includeWardrobeDiptych: false,
}

export const GALLERY_DIRECT_GENERATE_OPTS = {
  generationMode: 'direct' as const,
  includeWardrobeReferenceImages: true,
  includeWardrobeDiptych: false,
  fromDialog: true,
}

# SceneFlow Studio — Podcast Host Cloning Architecture Specification (v1.0)

> **Status:** Phase 1A–1E & Phase 2A–2B Implemented; Phase 3 (Vertex Avatar EAP) Ready  
> **Strategic Thesis:** Podcast host cloning is the wedge feature for SceneFlow Studio's **Social Media Creator & Video Podcaster Pro** tier (`$149/mo`). Validated by our **10-for-10 Google Flow Avatar (`@Me`) Benchmark**, native multimodal face+voice conditioning achieves **`5/5` likeness, `5/5` voice fidelity, `5/5` directable acting (energy, pauses, chuckles, synced gestures), and `5/5` multi-cam/two-host continuity**—delivering higher consistency and lower effort than physical studio filming (*"Groom Once, Film a Whole Season"*).

---

## 1. Benchmark Evidence & Core Design Rules

| # | Benchmarked Rule | Evidence | SceneFlow Module Owner |
| :--- | :--- | :--- | :--- |
| **1** | **QR "Groom Once" Front + ±45° + Voice Enrollment** | T1, T3, T8 (`5/5` pore/whisker fidelity + 45° side geometry) | [`src/lib/continuity/continuityPortalService.ts`](../src/lib/continuity/continuityPortalService.ts), [`src/models/ClientAssetSubmission.ts`](../src/models/ClientAssetSubmission.ts), [`src/lib/continuity/voiceDnaService.ts`](../src/lib/continuity/voiceDnaService.ts) |
| **2** | **"Triple-Stack" Continuity Lock + Dark-Key Studio Rule** | T1 vs T2, T7, T8 (`5/5` Avatar + Studio + Wardrobe; dark walls beat bright) | [`src/lib/creator/multiCamVirtualStudio.ts`](../src/lib/creator/multiCamVirtualStudio.ts), [`src/lib/video/buildSegmentEnhancedPrompt.ts`](../src/lib/video/buildSegmentEnhancedPrompt.ts) |
| **3** | **`<= 17 Word` / Syllable-Weighted Split + Expressive/Gesture-Sync Prompting** | T3, T4, T5, T6, T13 (syllable expansion; `(sync the fingers with the dialogue)`) | [`src/lib/scene/dialogueSegmentSplit.ts`](../src/lib/scene/dialogueSegmentSplit.ts), [`src/lib/video/buildSegmentEnhancedPrompt.ts`](../src/lib/video/buildSegmentEnhancedPrompt.ts) |
| **4** | **Intentional Multi-Cam Alternation (`No Same-Angle Jump Cuts`)** | T8 + T9 (Avatar + Frames blocked; end-frame-as-ref drifts Frame-0 pose) | [`src/lib/creator/retentionPacingEngine.ts`](../src/lib/creator/retentionPacingEngine.ts), [`src/lib/creator/multiCamVirtualStudio.ts`](../src/lib/creator/multiCamVirtualStudio.ts) |
| **5** | **`16:9` Master → `9:16` FFmpeg Smart-Crop Pipeline** | T4 (`9:16` dropped prompted studio; `16:9` `5/5`, cuts GPU COGS 50%) | [`src/lib/creator/shortsAndAutopilot.ts`](../src/lib/creator/shortsAndAutopilot.ts), [`src/lib/creator/kineticCaptionsEngine.ts`](../src/lib/creator/kineticCaptionsEngine.ts) |
| **6** | **Solo Creator + Recurring Co-Host Two-Shot Template** | T12 (`1` Avatar + `1` Character Ref = `5/5` both, zero voice bleed) | [`src/lib/creator/multiCamVirtualStudio.ts`](../src/lib/creator/multiCamVirtualStudio.ts), [`src/lib/series/episodeBatchPrompt.ts`](../src/lib/series/episodeBatchPrompt.ts) |
| **7** | **Automated `720p` Draft ASR + VLM Continuity QA Gate** | T7 (Take 1 stochastic repeated words `3/5` → Take 2 `5/5`) | Planned `src/lib/video/draftClipQaService.ts` + [`src/lib/gemini/omniVideoInteractions.ts`](../src/lib/gemini/omniVideoInteractions.ts) |

---

## 2. Dual-Horizon Engine Strategy

- **Horizon 1 (Live on GA Vertex AI):** QR enrollment captures Front + ±45° plates + 24kHz WAV consent/calibration → drives **Multi-Cam 2K Studio Plates + Chirp 3 / ElevenLabs Voice Cloning + Vertex Omni 1.2 Flash** (`REF` / `I2V` `presenter_lock` + P0 Audio Reference Conditioning allowlist in [`GOOGLE_STARTUP_POST_APPROVAL_PLAN.md`](./GOOGLE_STARTUP_POST_APPROVAL_PLAN.md)).
- **Horizon 2 (Drop-In Upgrade — Vertex Omni 1.3+ / Avatar EAP & 15s–30s Clips):** The exact same `HostIdentityBundle` mints a consent-verified **Vertex Avatar Identity Token** and lifts clip ceilings (`10s → 15s → 30s`) + stateful `previous_interaction_id` `EXT` with zero UX rewrite.

---

## 3. Core Architectural Invariants

1. **QR "Groom Once" Enrollment (`HostIdentityBundle`):** Mandatory pre-scan grooming/lighting/noise-floor prep checklist → 3-angle head capture (`0°`, `-45°`, `+45°`) → 24kHz mono LINEAR16 WAV capturing both Google Chirp 3 consent ([`voiceConsentScripts.ts`](../src/lib/continuity/voiceConsentScripts.ts)) and warm conversational podcast cadence.
2. **Triple-Stack Continuity Lock & Low-Key Studio Rule:** Pair `Host Identity` + `Dark-Key Studio Location Ref` + `Episode Wardrobe Ref`. Default studio presets in [`multiCamVirtualStudio.ts`](../src/lib/creator/multiCamVirtualStudio.ts) to low-key dark-wood/charcoal acoustic rooms (`meanLuminance <= 0.42`) and warn when custom uploads exceed `STUDIO_BRIGHT_WALL_LUMINANCE_THRESHOLD = 0.68`. Always bind Studio Location and Wardrobe references explicitly in prompt text.
3. **Syllable-Weighted `<= 17 Word` Split & Expressive/Gesture-Sync Prompting:** Expand decimals (`1.3`), tags (`4K`, `10s`), acronyms (`API`), and hyphenated compounds before counting; cap `10s` Avatar/Reference beats at **`<= 17` spoken words / `<= 38` syllables** (~8.5s spoken target) with per-locale multipliers (`es: 1.22`, `pt: 1.20`, `fr: 1.18`, `de: 1.25`) and CJK/Thai character rates. Upgrade flat single-word presenter tones (`calm`, `serious`, `neutral`), expand inline acting cues (`[chuckle]`, `[pause]`, `[lean in]`, `[energetic]`), enforce low-chest off-axis boom mic clearance, and auto-inject `(sync the hand gestures and finger counts directly with the spoken dialogue)` when countable gestures pair with dialogue.
4. **Intentional Multi-Cam Alternation:** Consecutive non-`EXT` `<= 10s` host beats MUST rotate camera angles (`medium_closeup` → `side_45_left` → `tight_closeup` → `wide_desk`) with explicit off-axis eyeline direction on 45° B-cams, preventing identical-angle Frame-0 jump-cut distortion.
5. **`16:9` Master → `9:16` FFmpeg Smart-Crop:** Always master host Avatar episodes in `16:9` (`1080p`/`4K`) with centered horizontal safe-zone framing and derive `9:16` Reels/Shorts/TikTok via zero-credit Cloud Run FFmpeg `crop_fill` (immune to native `9:16` studio backdrop drops; cuts GPU COGS by 50%).
6. **Solo Creator + Recurring Co-Host Two-Shot Template:** Pair `1` Host Avatar + `1` contrasting Character Reference in 35mm table two-shots (`<= 18` combined spoken words per `10s` beat), cross-cutting with Cam A/C Host singles and Cam D Co-Host singles.
7. **Automated `720p` Draft ASR + VLM Continuity QA Gate:** Inspect every `720p` draft via `gemini-3.8-flash` (WER, repeated-word stutter detection, truncated endings, unwanted music bleed, background drift) and auto-retry `1×` at `720p` before committing credits to stateful `1080p`/`4K` upscale.

---

## 4. Phased Delivery Status

- **Phase 1A–1D (Implemented):**
  - [`src/lib/scene/dialogueSegmentSplit.ts`](../src/lib/scene/dialogueSegmentSplit.ts) — spoken-token normalization, syllable/locale pacing metrics, `planHostAvatarDialogueSplits` (`10s`/`15s`/`30s` + two-host banter).
  - [`src/lib/creator/multiCamVirtualStudio.ts`](../src/lib/creator/multiCamVirtualStudio.ts) — `DARK_KEY_STUDIO_PRESETS`, `evaluateStudioBackdropLuminance`, `selectNextHostCameraAngle`, `HOST_BOOM_MIC_CLEARANCE_DIRECTIVE`, off-axis `eyelineDirective`, and `buildHostPodcastVideoPrompt`.
  - [`src/lib/video/buildSegmentEnhancedPrompt.ts`](../src/lib/video/buildSegmentEnhancedPrompt.ts) — `upgradeFlatPresenterTone`, `expandInlineHostActingCues`, `injectGestureDialogueSyncDirective`, `buildHostTripleStackBindingClause`, `hostPodcastMode`, and `shortsSafeZone`.
  - [`src/lib/creator/retentionPacingEngine.ts`](../src/lib/creator/retentionPacingEngine.ts) — guaranteed non-repeating host camera alternation + `requiresIntentionalAngleCut` flag on consecutive `<= 10s` non-`EXT` beats.
  - [`src/lib/creator/shortsAndAutopilot.ts`](../src/lib/creator/shortsAndAutopilot.ts) — `shouldRenderHostMasterIn16x9`, `HOST_SHORTS_SAFE_ZONE_PROMPT_HINT`, and Avatar `crop_fill` enforcement.
- **Phase 1E (Implemented):**
  - [`src/lib/continuity/hostEnrollmentService.ts`](../src/lib/continuity/hostEnrollmentService.ts) — `HostIdentityBundle`, `HOST_GROOMING_PREP_ITEMS`, `HOST_CALIBRATION_SCRIPT_BY_LOCALE`, `validateHostGroomingChecklist`, `computeHostEnrollmentReadiness`, `buildHostEnrollmentPortalSlots`, `resolveHostPlateForCameraAngle`, and `mergeHostEnrollmentSubmissionIntoCharacter`.
  - [`src/models/ClientAssetSubmission.ts`](../src/models/ClientAssetSubmission.ts) & [`src/lib/continuity/continuityPortalService.ts`](../src/lib/continuity/continuityPortalService.ts) — `host_angle` slot type, `portalMode: 'host_enrollment'`, and automatic `hostIdentityBundle` promotion.
  - [`src/app/api/creator/host-enrollment/qr/route.ts`](../src/app/api/creator/host-enrollment/qr/route.ts) — Authenticated QR `"Groom Once"` mobile enrollment session generator.
- **Phase 2A (Implemented):**
  - [`src/lib/video/draftClipQaService.ts`](../src/lib/video/draftClipQaService.ts) — Deterministic ASR WER, consecutive repeated-phrase stutter detection (T7), truncated-ending detection (T6), cadence check, and multimodal `gemini-3.8-flash` `720p` draft audio+visual inspector (`inspectDraftClipWithGemini`).
  - [`src/app/api/segments/[segmentId]/draft-qa/route.ts`](../src/app/api/segments/[segmentId]/draft-qa/route.ts), [`src/lib/video/generateSegmentVideo.ts`](../src/lib/video/generateSegmentVideo.ts), [`src/app/api/segments/[segmentId]/generate-asset/route.ts`](../src/app/api/segments/[segmentId]/generate-asset/route.ts), and [`src/components/vision/scene-production/types.ts`](../src/components/vision/scene-production/types.ts) — Full `720p` draft QA gate wiring before `1080p`/`4K` upscale.
- **Phase 2B (Implemented):**
  - [`src/config/series/productionFormats.ts`](../src/config/series/productionFormats.ts) & [`src/lib/series/episodeBatchPrompt.ts`](../src/lib/series/episodeBatchPrompt.ts) — `solo_plus_ai_cohost` Series Studio preset with 4-shot banter grammar (`<= 18` combined words per two-shot, `<= 17` words per single, contrasting co-host vocal register, dark-key studio).
  - [`src/components/vision/scene-production/HostEnrollmentQrModal.tsx`](../src/components/vision/scene-production/HostEnrollmentQrModal.tsx) & [`src/components/vision/scene-production/StudioHostPresenterModal.tsx`](../src/components/vision/scene-production/StudioHostPresenterModal.tsx) — Live QR `"Groom Once"` Mobile Enrollment modal wired into 2K Studio Host Presenter (`QR Host Scan` trigger, scannable QR code, prep checklist, readiness meter, 4 capture slots, calibration script).
  - [`src/components/vision/scene-production/DraftClipQaBadge.tsx`](../src/components/vision/scene-production/DraftClipQaBadge.tsx) & [`src/components/vision/scene-production/BeatVideoGallery.tsx`](../src/components/vision/scene-production/BeatVideoGallery.tsx) — Inline `720p` Draft QA trigger & Verified / Advisory / Flagged + Retry badge right beside Upscale controls.
- **Phase 3 (Vertex EAP / Omni 1.3+):** Consent-verified Vertex Avatar conditioning adapter + multi-avatar two-host + `15s`/`30s` duration flip.

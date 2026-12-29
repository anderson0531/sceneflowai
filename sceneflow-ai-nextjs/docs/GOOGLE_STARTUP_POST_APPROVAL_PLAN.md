# SceneFlow LLC — Google for Startups Post-Approval Request Plan

> **Status:** Saved for post-approval execution (companion to [`GOOGLE_STARTUP_APPLICATION.md`](./GOOGLE_STARTUP_APPLICATION.md))  
> **Legal Entity:** `SceneFlow LLC` *(Wyoming LLC, formed December 5, 2026)*  
> **GCP Project ID / Number:** `sceneflowai-2d3e6` (`809352734041`) — `sceneflowai.studio` Organization  
> **Primary Applicant / Billing Admin:** `brian@sceneflowai.studio`  
> **Current Program Track:** Google for Startups Cloud Program — **Start Tier (`$2,000`)** *(with Scale AI-First Track up to `$350,000` upon Pre-Seed/Seed milestone)*  
> **Production App:** https://sceneflowai.studio

---

## Core Strategic Thesis

Higher priority tiers and quota increases on Google Cloud eliminate `429` throttling and stabilize latency, **but they do not alter the underlying model weights or visual quality of `gemini-omni-1.2-flash`**. To directly reduce "AI slop" and character/scene drift across SceneFlow's Continuity Vault, prioritize:

1. **Vertex AI feature allowlists** (Audio Reference conditioning & film-production RAI `personGeneration`),
2. **GA cinema-model fixed quotas & multi-region routing** (`veo-3.1-generate-001` / `veo-3.1-fast-generate-001`, `gemini-nano-banana-3`, `gemini-3.8-flash`),
3. **Trusted Tester / Early Access Program (EAP)** pipelines for next-gen Veo / Omni models, and
4. **Zero-wait stateful API workflows** (`720p` draft → multi-turn `previous_interaction_id` edit → VLM QA → `1080p`/`4K` upscale)—while protecting startup credits from excluded fixed-term subscriptions and 3P models.

---

## 1. Credit Protection Guardrails (Read Before Activating Anything)

- **100% Credit-Eligible (First-Party PayGo Only):**
  - `gemini-omni-1.2-flash` (`global` Interactions API, PayGo)
  - `veo-3.1-generate-001`, `veo-3.1-fast-generate-001`, `veo-3.1-lite-generate-001` (regional `predictLongRunning`, PayGo / Fixed Quota)
  - `gemini-nano-banana-3`, `gemini-3.1-flash-image` (`global`, PayGo)
  - `gemini-3.8-flash`, `gemini-3.6-flash` (`global`, PayGo)
  - Cloud Run (`nvidia-l4`), GCS, Cloud SQL Postgres, Google Cloud TTS
- **EXCLUDED from Startup Credits (Billed Directly to Card):**
  - **Provisioned Throughput (PT):** Fixed-term GSU subscriptions (including 1-week terms) are excluded as fixed-term subscriptions. **Do not purchase PT against startup credits.**
  - **Third-Party (3P) Models & Marketplace:** Anthropic Claude via Model Garden and all Marketplace 3P services are excluded.
  - **Priority PayGo Caveat:** Priority PayGo targets text/agent models (Gemini Pro/Flash), not Omni video—confirm 100% startup-credit coverage before enabling even on text models.

---

## 2. Codebase Baseline Audit: Already Live vs. Real Gaps

| Capability | Current SceneFlow Status | Codebase Reference | Action Needed |
| :--- | :--- | :--- | :--- |
| **Vertex AI `global` + regional endpoints** | **Already Live** | `src/lib/config/modelConfig.ts`, `src/lib/gemini/videoClient.ts` | No migration needed. Optionally raise `MAX_VERTEX_GEMINI_REFERENCE_IMAGES` (`8 → 10`) in `src/lib/vision/referenceLimits.ts` for props/locations (keeping human plates `<= 4`). |
| **GA Veo 3.1 + Nano Banana 3 multi-model routing** | **Already Live** | `gemini-nano-banana-3` default stills; `veo-3.1-generate-001` (`us-central1`) for Action F2V, Premium hero shots, and Omni timeout failover | Request regional RPM increases (`us-central1` + `us-east1` / `us-west1`) and RAI `personGeneration` allowlist. |
| **Async execution (`background=true`) + jittered retry** | **Already Live** | `src/lib/gemini/omniVideoInteractions.ts`, `src/lib/gemini/videoClient.ts` | Already hardened (inline PNG→JPEG compression, `15s` initial poll delay, automatic Omni→Veo failover). |
| **VLM Continuity Self-Review** | **Live for Stills; Missing for Clips** | Phase 1B async VLM still auto-flagger on `main` | Extend VLM continuity inspection to `720p` draft clips before `1080p`/`4K` upscale. |
| **Audio Reference Allowlist (`gemini-omni-1.2-flash`)** | **Blocked / Not Allowlisted** | Not yet wired | **Priority #1 Google Cloud allowlist request.** Bridges Voice Studio TTS tracks directly into lip-synced video. |
| **Draft (`720p`) → Conversational Edit → Upscale** | **Partially Wired** | `interaction:...` IDs already stored (`veoVideoRef`, 48h TTL) and passed via `previous_interaction_id` for `EXT` | Ship "Refine This Take" multi-turn edit UX + `720p` draft → `1080p`/`4K` upscale flow. |
| **Omni 15s Native Clips** | **Capped at 10s in SceneFlow** | `MAX_VEO_VIDEO_CLIP_SECONDS = 10` in `src/lib/config/modelConfig.ts` | Omni 1.2 Flash supports `3–15s` (non-FTV); FTV stays `3–10s`; EXT up to `40s` total; Veo failover clamps to `8s`. Unlock `12s`/`15s` selectively if needed. |
| **Deterministic `seed` on Omni** | **Not Yet Wired** | Not in `buildOmniInteractionRequestBody` | Probe live Interactions schema first and wrap in strip-on-400 fallback (Interactions strictly rejects undocumented fields). |

---

## 3. Execution Checklist — Post-Approval Actions

### Phase 1 — Immediately Upon Start Tier (`$2,000`) Approval (This Week)

> **Note on Start Tier (`$2,000`):** The Start Tier is self-serve and does **not** automatically bundle a dedicated Startup Success Manager, Enhanced Support credits, or EAP/Trusted Tester access. Execute self-serve quota & allowlist steps immediately, and open a Cloud Billing / Startup Support inquiry for human routing on gated Vertex Media allowlists.

- [ ] **1. Verify Billing & Credit Linkage:** Confirm `sceneflowai-2d3e6` (`809352734041`) is attached to the credited `SceneFlow LLC` billing account (`$0.00` prior balance) and verify startup credits appear active under **Billing → Credits**.
- [ ] **2. Set Billing Budget Alerts:** Configure Cloud Billing budget alerts at **25% / 50% / 75% / 90%** of `$2,000` + a separate `$50` alert for **non-credit-eligible SKUs** (catches any accidental 3P or subscription spend immediately).
- [ ] **3. Request Priority PayGo / Fixed-Quota Increases in Cloud Console (`IAM & Admin → Quotas & System Limits`):**
  - [ ] **`veo-3.1-generate-001` & `veo-3.1-fast-generate-001` (`us-central1`):** Request RPM / concurrent online prediction increase (e.g., `50 → 150 RPM`) and enable **`us-east1` + `us-west1`** for multi-region failover.
  - [ ] **`gemini-nano-banana-3` (`global`):** Raise concurrent IPM/RPM limits for uninterrupted multi-scene storyboard batch renders.
  - [ ] **`gemini-3.8-flash` (`global`):** Raise RPM/TPM limits so Shot Director, Resonance Analysis, and VLM Continuity QA avoid `2800ms` timeout failover down to `gemini-3.6-flash`.
  - [ ] **`gemini-omni-1.2-flash` (`global` Interactions API):** Confirm project fixed-quota / Agent Platform entitlement and concurrency ceiling for `10s–15s` clips at `1080p`/`4K` and `40s` extension chains.
- [ ] **4. Submit Vertex AI Generative Media Allowlist Requests (Project `sceneflowai-2d3e6` / `809352734041`):**
  - [ ] **P0 — Audio Reference Conditioning (`gemini-omni-1.2-flash`, `global`):** Request project allowlist for audio reference input conditioning so SceneFlow Voice Studio tracks can drive lip-sync and multi-speaker pacing.
  - [ ] **P1 — Film-Production RAI (`personGeneration: allow_all`):** Request project allowlist across Veo 3.1, Omni 1.2 Flash, and Nano Banana 3 to minimize false-positive safety blocks (`15236754` / `17301594` / `content_blocked`) on fictional cast members in scripted films.

### Phase 2 — Scale Tier (`$350,000` AI Track) & Trusted Tester / EAP (Q1 2027 / Upon Funding or Cohort Eligibility)

- [ ] **5. Upgrade to AI Startup Scale Tier (when eligible via Pre-Seed / Seed within 5 yrs or Series A within 12 mos from verified investor/accelerator):**
  - Unlocks up to **`$350,000`** in Cloud credits over 2 years (`$250K` Year 1 + `$100K` Year 2), up to **`$12,000`** in **Enhanced Support credits**, and an assigned **Startup Success Manager + Customer Engineer (CE)**.
- [ ] **6. Book Generative Media CE Architecture Review & Trusted Tester Nomination:**
  - Use CE sponsorship to expedite any pending allowlists and nominate `sceneflowai-2d3e6` for **Veo next-gen (Veo 3.2 / Veo 4)**, **Omni Pro / 2.x**, and **Nano Banana next-gen** Trusted Tester / EAP cohorts.
  - Position SceneFlow's Continuity Vault + VLM auto-flagger telemetry as structured continuity benchmark feedback for the Vertex Media PM team.
- [ ] **7. Evaluate Google for Startups Accelerator: AI First (equity-free, 10–12 weeks) & Google AI Futures Fund:**
  - Confirm founder bandwidth (10-week commitment for Accelerator) before applying; strongest pathway to DeepMind EAP model access and Cloud TPU credits.

### Phase 3 — Parallel Track: NVIDIA Inception Offloading (Already Approved)

Keep Google credits 100% focused on 1P PayGo Vertex models; use **NVIDIA Inception** partner GPU credits / NIM for workloads Google excludes or prices inefficiently:

- [ ] **8. Open-Weight 4K Video Upscaling Pipeline:** Generate locked takes at `720p`/`1080p` on Vertex AI, then upscale final export masters via open-weight video upscalers (e.g., SeedVR / Real-ESRGAN / FlashVSR) on Inception partner GPU credits (Nebius / AWS Activate / NIM).
- [ ] **9. Optional Custom Character Identity-Lock LoRAs & Audio Post:** Reserve Inception GPU credits for episodic series identity adapters or open-weight audio/voice post-processing without triggering 3P Google Cloud billing.
- [ ] **Guardrail:** Keep interactive media assets in a single primary store (Vercel Blob / GCS) and transfer **only locked final renders** cross-cloud to prevent egress fees and editing latency.

### Phase 4 — Zero-Wait Engineering Backlog (No Google Approval Needed)

- [ ] **10. Draft (`720p`) → Conversational Multi-Turn Edit (`previous_interaction_id`) → Upscale (`1080p`/`4K`):** Add a "Refine This Take" action reusing persisted `interaction:...` handles (48h TTL) to fix props/lighting without full clip regeneration.
- [ ] **11. Extend Phase 1B VLM Continuity Auto-Flagger to Clips:** Sample start/mid/end keyframes from `720p` draft clips and run async `gemini-3.8-flash` continuity QA before committing to `1080p`/`4K` upscale.
- [ ] **12. Optional `12s` / `15s` Omni Duration Selector (Non-FTV Only):** Extend `VeoClipDuration` in `src/lib/config/modelConfig.ts` for Standard Omni dialogue/multi-shot beats while clamping FTV `<= 10s` and Veo failover `<= 8s`.
- [ ] **13. Schema-Probe `generation_config.seed`:** Test whether Vertex Interactions accepts `generation_config.seed` on `gemini-omni-1.2-flash`; if accepted, wire with automatic strip-on-400 fallback.

---

## 4. Copy-Paste Request Brief (Cloud Support / Startup CE / Allowlist Intake)

> **Subject:** SceneFlow LLC (`sceneflowai-2d3e6` / `809352734041`) — Vertex AI Generative Media Allowlists & PayGo Quota Request
>
> Hi Google Cloud / Startup Team,
>
> We are building **SceneFlow Studio** (`https://sceneflowai.studio`, operated by **SceneFlow LLC**), a multi-tenant generative AI video SaaS platform anchored on **Vertex AI** (`gemini-nano-banana-3`, `gemini-omni-1.2-flash` on `global` Interactions API, GA `veo-3.1-generate-001` / `veo-3.1-fast-generate-001` on `us-central1`, and `gemini-3.8-flash` for script/shot direction and VLM continuity QA).
>
> Following our **Google for Startups Cloud Program** approval, we want to keep 100% of our workload on first-party Pay-as-you-go Vertex AI while unlocking key continuity and reliability capabilities for production launch:
>
> 1. **Allowlist — Audio Reference Conditioning (`gemini-omni-1.2-flash`, `global`):** Enable audio reference inputs on project `sceneflowai-2d3e6` (`809352734041`) so our Voice Studio dialogue tracks can drive lip-sync and speaker pacing directly inside Omni video generation.
> 2. **PayGo Fixed Quota & Multi-Region — GA Veo 3.1 (`veo-3.1-generate-001` & `veo-3.1-fast-generate-001`):** Increase regional RPM/concurrency in `us-central1` (`50 → 150 RPM`) and enable `us-east1` and `us-west1` to prevent `429` throttling during action-shot F2V and hero-shot batch renders.
> 3. **Allowlist — Film-Production RAI (`personGeneration: allow_all`):** Allowlist `sceneflowai-2d3e6` across Veo 3.1, Omni 1.2 Flash, and Nano Banana 3 to reduce false-positive safety blocks on fictional cast members in scripted drama and family films (we enforce authenticated user accounts, credit-hold metering, and upstream prompt moderation).
> 4. **PayGo Quota — `gemini-nano-banana-3` & `gemini-3.8-flash` (`global`):** Raise concurrent IPM/RPM ceilings for batch storyboard generation, Shot Director, and automated VLM continuity verification.
> 5. **Trusted Tester / EAP Interest:** We would welcome nomination to upcoming **Veo / Omni next-generation Generative Media EAP cohorts**. Our pipeline produces structured frame-by-frame continuity metrics and can provide systematic benchmark feedback to the Vertex Media product team.
>
> **Account Details:**
> - **Legal Entity:** SceneFlow LLC
> - **GCP Project ID / Number:** `sceneflowai-2d3e6` / `809352734041`
> - **Billing Admin Email:** `brian@sceneflowai.studio`
> - **Live Studio URL:** https://sceneflowai.studio
>
> Thank you,  
> Brian Anderson — Founder, SceneFlow LLC

---

## 5. Active Application Update / Email Follow-Up (Podcast Host Cloning & Avatar EAP Addendum)

> **Use Case:** Reply directly in the active **Google for Startups Cloud Program** email correspondence thread to refresh our application status and put **SceneFlow LLC (`sceneflowai-2d3e6`)** back into active tracking—highlighting our freshly completed **10-for-10 Google Flow Avatar (`@Me`) + Omni Flash creator benchmark** (companion spec: [`PODCAST_HOST_CLONING_ARCHITECTURE.md`](./PODCAST_HOST_CLONING_ARCHITECTURE.md)).

> **Subject:** Re: SceneFlow LLC (`sceneflowai-2d3e6`) — Application Update: Longform Production Orchestration (200–300× Vertex AI Multiplier) & Omni Avatar Benchmark
>
> Hi Google for Startups Team,
>
> Following up on our **SceneFlow LLC** (`https://sceneflowai.studio`, GCP Project `sceneflowai-2d3e6` / `809352734041`) application with a key product and engineering milestone that directly expands our planned first-party Vertex AI compute volume.
>
> **Why SceneFlow Is a 200–300× Vertex AI Compute Multiplier (Not Another Single-Clip Tool):**  
> Standalone prompt-and-clip tools (including Google Flow's consumer UI) excel at single-shot creation, but a real **200–300 shot longform episode, documentary, podcast series, or client film** is operationally unsustainable without end-to-end orchestration. **SceneFlow Studio** is the longform video production orchestration and automation platform built on top of Google Cloud Vertex AI—connecting **Series Management** (persistent Series Bible & Continuity Vault), **Blueprint Concept Optimization**, production-stage **Audience Resonance**, concurrent **Production Agent** batch waves, automated shot-by-shot **Flow Director** visual QA, and **Screening Room** client/team review into a single governed pipeline. Every completed longform project drives **200–300× more sustained first-party PayGo Vertex AI API calls** (`gemini-omni-1.2-flash`, `veo-3.1-generate-001`, `gemini-nano-banana-3`, `gemini-3.8-flash`, and Chirp 3 Instant Custom Voice) than one-off prompt wrappers.
>
> **Fresh 10-for-10 Creator Podcast Benchmark:**  
> We also just completed a structured **10-scenario creator podcast benchmark** validating Google's experimental **Flow Avatar (`@Me`) + Omni Flash** workflow across medium/extreme close-ups, boom-mic proximity, dynamic vocal acting (high energy, pauses, chuckles), technical brand diction, 45° off-axis multi-cam cuts with combined Studio Location + Wardrobe references, two-host zero-bleed banter, and gesture-synced delivery—scoring **5/5 likeness and 5/5 voice fidelity across all 10 runs**. Based on those results, we are anchoring **SceneFlow's Social Media Creator & Video Podcaster Pro** tier `100%` on first-party Vertex AI rather than third-party video engines.
>
> As our application moves forward, we would love to be tracked for both **Startup Cloud Credits** and upcoming **Vertex AI Generative Media EAP / Trusted Tester cohorts** on four specific production capabilities:
> 1. **Consent-Verified Identity / Avatar Conditioning Tokens (Omni 1.3+ EAP):** Enterprise multi-tenant SaaS access to bundled face+voice identity conditioning (analogous to Chirp 3's `voices:generateVoiceCloningKey` consent pattern).
> 2. **Multi-Avatar Shots (`2+` Consent Tokens):** Supporting two verified human co-hosts in a single multi-speaker podcast frame.
> 3. **Full API Duration (`15s` Today → `30s` Roadmap) + Stateful `previous_interaction_id` `EXT` for Avatar Clips:** Recognizing that the `10s` cap is a Flow UI constraint (whereas Omni 1.2 Flash already supports `15s` non-FTV clips on Vertex AI), confirming full `15s–30s` native duration and continuous face+voice latent retention across `EXT` takes when Avatar conditioning is exposed at the API layer (plus whether Avatar + Start Frame conditioning is supported via API).
> 4. **Audio Reference Conditioning Allowlist (`gemini-omni-1.2-flash`, `global`):** Enabling multilingual lip-synced host dubbing across 70+ creator languages today while native Avatar enrollment remains English-only.
>
> Happy to share our full 10-clip benchmark log and automated `720p` draft ASR+VLM continuity QA telemetry with the Vertex Media PM / CE team whenever helpful. Please let me know if any additional documentation is needed on our end to move `sceneflowai-2d3e6` forward.
>
> Best regards,  
> **Brian Anderson**  
> Founder, SceneFlow LLC (`brian@sceneflowai.studio`)  
> https://sceneflowai.studio | GCP Project: `sceneflowai-2d3e6` (`809352734041`)

# SceneFlow LLC — Google for Startups Cloud Program Application

> **Pre-Submission Hardening Checklist (Complete Before Clicking Submit):**
> - [x] **LLC Formed & Business Address Notarized:** `SceneFlow LLC` (Wyoming LLC, formed December 5, 2026) · `2900 W Anderson Ln, Ste C200 #3134, Austin, TX 78757, United States`.
> - [x] **EIN Issued (`43-3328254`):** Plugged into [`src/config/legal/legalCopy.ts`](../src/config/legal/legalCopy.ts) — push to `main` and verify `https://sceneflowai.studio/legal` matches 1:1 before submitting.
> - [ ] **Clean Billing Profile (High Priority):** Clear `018BC7-19AC32-7CE0EE` to `$0.00` balance due, and **create a fresh Google Payments Profile + Billing Account under `SceneFlow LLC`** (new EIN + Mercury/Relay card) linked to `sceneflowai-2d3e6` so prior `LifeFocus, LLC` / past-due history does not trigger automated credit-eligibility rejection.
> - [ ] **Incognito Share Link Verification:** Confirm Cloud SQL + Vertex AI are live and verify all 4 share URLs below return HTTP 200 (not 404) in an Incognito browser before submitting.

> **Entity Details (Formed Dec 5, 2026 — Plug In EIN & New Billing Account ID Before Submit):**
> - **Legal Entity Name:** `SceneFlow LLC` *(Wyoming LLC, formed December 5, 2026 — `< 24 months` old for clean `$2,000` Start Tier + 5-year Scale AI track eligibility)*
> - **EIN / Registration #:** `43-3328254`
> - **Registered Mailing Address:** `2900 W Anderson Ln, Ste C200 #3134, Austin, TX 78757, United States`
> - **GCP Billing Account ID:** `[NEW_LLC_BILLING_ACCOUNT_ID]` *(clean `SceneFlow LLC` billing account with `$0.00` due linked to `sceneflowai-2d3e6` under `sceneflowai.studio` org; legacy `018BC7-19AC32-7CE0EE` cleared to `$0.00`)*

---

## Executive Summary

**Company:** `SceneFlow LLC` *(DBA: SceneFlow AI / SceneFlow Studio)*  
**Product Category:** Multi-Tenant Generative AI Video SaaS Platform & Continuity Operating System *(100% Self-Serve Software Subscriptions & Usage Credits — Not an Agency, Production House, or Consultancy)*  
**Stage:** Pre-Seed / Private Pre-Launch Cohort (Public 1.0 Self-Serve Checkout Opening January 2027)  
**Industry:** Generative AI Media Software / Creator Economy & B2B SaaS  
**Program Track:** Google for Startups Cloud Program — **Start Tier (`$2,000`)** *(with future Scale / AI-First Track expansion upon Q1 2027 commercial traction / Seed milestone)*  
**Website:** https://sceneflowai.studio  
**Sample Storefront:** https://sceneflowai.studio/showcase  
**Founding Operator Charter:** https://sceneflowai.studio/founding-operators  
**Primary Applicant & Billing Admin Email:** `brian@sceneflowai.studio` (Workspace Super Admin: `admin@sceneflowai.studio`; Support: `support@sceneflowai.studio`)  
**GCP Project ID / Number:** `sceneflowai-2d3e6` (`809352734041`) — Under `sceneflowai.studio` Organization  

---

## Portal Copy-Paste: 100-Word Product Summary

> SceneFlow Studio (`https://sceneflowai.studio`) is a multi-tenant generative AI video SaaS platform anchored on Google Cloud Vertex AI (Gemini, Imagen 4, Veo 3.1 + EXT), Cloud Run, GCS, Cloud SQL, and YouTube Data API v3. Unlike isolated 10-second clip tools, SceneFlow provides an integrated Continuity Operating System—Series Room, Blueprint Room with Audience Resonance™ pre-render QA, Continuity Vault (multi-age character & wardrobe locks), Autonomous Production Agent, 70+ language dubbing, and native YouTube Series Playlist & Multi-Language Audio publishing. Self-serve plans (`$9` Explorer; `$29` PAYG; `$49–$599/mo`) empower creators, L&D teams, and independent agencies to direct long-form video.

---

## Architecture — Google Cloud-Anchored AI & Media Core

SceneFlow’s web frontend runs on Vercel edge hosting while its **core AI intelligence, continuity storage, relational database, GPU media rendering, and video distribution flywheel are anchored on Google Cloud**:

| Layer | Google Cloud Service | Role in SceneFlow Studio |
|-------|----------------------|--------------------------|
| **Story, AR & Agent Intelligence** | **Vertex AI (Gemini)** | Primary orchestration for Series Bibles, Blueprint treatments, scriptwriting, Audience Resonance™ beat-by-beat QA, Autonomous Production Agent, FlowDirector video QA, and native multilingual story authoring (`localeDirective`) |
| **Visual Continuity & Keyframes** | **Vertex AI (Imagen 4 / Gemini Image)** | Multi-age Continuity Vault character turnarounds, wardrobe/prop locks, and Clip-First bookend keyframes (`englishForModel` normalized) |
| **Motion Video & Dialogue Extension** | **Vertex AI (Veo 3.1 + EXT)** | Managed Standard-mode video generation and continuous multi-shot `EXT` dialogue chains *(alongside optional Creative-mode / user BYOK routing)* |
| **Video Rendering & Assembly** | **Google Cloud Run Jobs (`nvidia-l4`)** | Containerized FFmpeg 4K stream stitching (`h264_nvenc` + `libx264` fallback), EBU R128 audio ducking, and multi-language muxing |
| **Storage & Relational Database** | **GCS + Cloud SQL Postgres** | Continuity Vault media storage, credit ledgers, `content_translations` i18n cache, consent audit logs, and render job specs |
| **Series Distribution & Sync** | **YouTube Data API v3 (OAuth + MLA)** | End-to-end Series publishing into structured YouTube Playlists (Brand Accounts & creator channels) with chapter timestamps, zero-login client publish handoff, and Multi-Language Audio (`audiotracks`) on eligible channels |

**Every approved episode produced and published on SceneFlow drives compounding Vertex AI, Cloud Run, GCS, and Cloud SQL consumption while feeding long-form, multilingual episodic series directly into YouTube.**

---

## Reviewer Demo URLs (Verify All Return HTTP 200 in Incognito Before Submitting)

| Resource | URL |
|----------|-----|
| Main Studio Landing & Dubbed Hero Trailers | https://sceneflowai.studio |
| 6 Playable Production Verticals (14 Storefront Locales) | https://sceneflowai.studio/#production-examples |
| Interactive Studio Capabilities & Production Agent | https://sceneflowai.studio/#key-features |
| White-Label B2B SaaS Engine & Margin Calculator | https://sceneflowai.studio/#video-services |
| Sample White-Label Storefront (*Keepsake Cinema*) | https://sceneflowai.studio/showcase |
| Continuity Vault SaaS Pricing & Tiers | https://sceneflowai.studio/#pricing |
| Trust, IP Safeguard & Google Cloud Infrastructure | https://sceneflowai.studio/#trust-safety |
| Flagship Drama — Screening Room (*The White City Current*) | https://sceneflowai.studio/TheWhiteCityCurrent |
| Flagship Drama — Series Room Bible | https://sceneflowai.studio/s/series/cb7cc9e663a87a074e37c62636ef8c00 |
| Flagship Drama — Blueprint Room Share | https://sceneflowai.studio/blueprint/share/5GDScu72NC7SWo1ioPMwzUxTg9KM2joz |
| Flagship Drama — Script Audience Resonance | https://sceneflowai.studio/share/script-resonance/_uHqaPHdsD0ZfdJoEwtnHBi4DiAJBW9s |
| Legal Hub, Privacy, Terms, Trust & Refunds | https://sceneflowai.studio/legal · `/privacy` · `/terms` · `/trust-safety` · `/refunds` · `/contact` |

---

## Market Problem & Differentiated SaaS Solution

**Creators, L&D teams, and SMBs need long-form narrative and commercial video—while first-generation AI video tools remain stuck in disconnected 5–10 second clips or static slide-avatars.**

SceneFlow solves five structural bottlenecks in one multi-tenant SaaS studio (`Series Room → Blueprint Room → Production Stage → Final Cut → Screening Room & YouTube Distribution`):

1. **Audience Resonance™ Pre-Render QA Firewall:** Vertex AI Gemini scores narrative pacing, character depth, and commercial viability beat-by-beat *before* GPU video spend—preventing wasted clip regenerations.
2. **Continuity Vault + Bookend Keyframe Director:** Locks multi-age cast turnarounds, wardrobes, props, and start/end keyframes (`t=0s → t=T`) across 15-to-60+ minute productions.
3. **Unified Autonomous Production Agent + Granular Direct Control:** New storytellers generate full scenes with one click, while experienced directors retain frame-accurate camera, lens, lighting, and audio control (with BYOK support on Operator Pro & Agency Scale).
4. **3-Layer Global Localization (14 UI Locales + 70+ Delivery Languages):** Separates Interface Locale (`14` global languages), Story Locale (authored natively in Gemini), and English-normalized machine prompts (`englishForModel`) so Imagen and Veo never suffer non-English visual degradation.
5. **Compounding Series Continuity & Native YouTube Distribution Flywheel:** Shared Series Continuity Libraries make every subsequent episode faster and visually consistent while driving fresh Vertex AI and Cloud Run compute—then ship finished episodes straight into organized YouTube Series Playlists with chapter timestamps, zero-login client publish handoff, and Multi-Language Audio (`audiotracks`) where channel features allow.

---

## Commercial Business Model & 12-Month GCP Spend Forecast

- **Whop Merchant of Record Integrated (`PRELAUNCH_ACCESS_ONLY` Founding Operator Cohort Active Now → Opening Public Self-Serve Checkout January 2027):**
  - **Explorer Test Flight:** `$9` one-time (`750` credits, 30-day retention)
  - **Creator Starter (PAYG):** `$29` one-time (`2,000` credits, 12-month shelf life, `25 GB` Vault)
  - **Monthly SaaS Subscriptions:** `$49/mo` Creator Studio (`4,500 cr/mo`, `50 GB` Vault) · `$149/mo` Operator Pro (`10,000 cr/mo`, `150 GB` White-Label Client Vault + BYOK) · `$599/mo` Agency Scale (`45,000 cr/mo`, 10 PM seats, Custom Domain, `750 GB` Vault) *(2 months free on annual prepaid; `+$15/mo` per `+100 GB` Vault storage; `$19/mo` Pause-to-Vault Hosting)*
  - **12-Month Subscriber Credit Packs:** `$25` (`2,000 cr`), `$100` (`9,000 cr`), `$250` Operator Bulk (`25,000 cr`)

### Grounded 12-Month Google Cloud Consumption Trajectory

| Milestone Window | Active Paid Workspaces (Target) | Primary GCP Workloads | Projected Monthly GCP Spend |
| :--- | :---: | :--- | :---: |
| **Dec 2026 (Pre-Launch QA)** | 15–25 Founding Operators (Early Access) | Vertex AI Veo 3.1 + EXT flagship 6-vertical renders, end-to-end QA, Cloud Run FFmpeg L4 | **~$2,000** *(covered by Start Tier grant)* |
| **Q1 2027 (1.0 Launch Waves)** | 75 → 200 | Vertex AI Gemini + Imagen 4 + Veo 3.1, Cloud SQL, GCS Continuity Vault | **$3,500 – $7,500 / mo** |
| **Q2–Q3 2027 (Global Ramp)** | 300 → 600 | Multi-episode series production, 70+ language Cloud Run renders, GCS | **$10,000 – $18,000 / mo** |
| **Q4 2027 (Scale Track)** | 800 – 1,200+ | High-concurrency Vertex AI + Cloud Run L4 + GCS archive | **$22,000 – $35,000+ / mo** |

---

## The Ask

1. **Start Tier (`$2,000` Cloud Credits — Immediate Pre-Launch Need):** Directly funds December 2026 end-to-end production QA, Veo 3.1 + EXT flagship vertical verification, Cloud Run L4 mastering benchmarks, and initial Founding Operator onboarding ahead of our January 2027 self-serve commercial release.
2. **Scale / AI-First Track Pathway (2027):** Upon Q1 2027 commercial traction and/or Seed fundraising (or qualifying ecosystem partner eligibility), expand onto the Google for Startups Scale AI track to scale Vertex AI and Cloud Run compute across 14 storefront locales.
3. **Technical Guidance:** Best practices for Vertex AI Veo 3.1 throughput quotas, Gemini context caching, and Cloud Run L4 media transcoding efficiency.

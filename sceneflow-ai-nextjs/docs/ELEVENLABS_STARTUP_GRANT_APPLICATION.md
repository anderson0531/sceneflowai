# SceneFlow LLC — ElevenLabs Startup Grants Application

> **Pre-Submission Hardening & Timing Warning (Read Before Submitting Feathery Form `#N5SXM9`):**
> - **12-Month Clock Starts Upon Activation:** ElevenLabs Startup Grants is a one-shot `33,000,000`-character grant that expires 12 months from activation. Because `PRELAUNCH_ACCESS_ONLY` currently gates self-serve checkout until **January 2027**, submit either right as Wave 1 Founding Operators begin active production or immediately ahead of self-serve launch so you don't burn grant runway on an idle waitlist.
> - **Codebase Alignment Applied Below:** Earlier drafts pitched ElevenLabs custom voice cloning (retired `410 Gone` in [`api/tts/elevenlabs/voice-clone/route.ts`](../src/app/api/tts/elevenlabs/voice-clone/route.ts)) and Blueprint share narration (currently routed to Vertex `gemini-tts` in [`api/tts/elevenlabs/route.ts`](../src/app/api/tts/elevenlabs/route.ts)). This hardened copy pitches **strictly** what runs on ElevenLabs in production code today: **Multi-Character Scene Dialogue & Narration (`eleven_multilingual_v2` / `eleven_v3`), Voice Design Studio (`text-to-voice`), ElevenLabs Music (`music_v1`), and 70+ Language Scene Dubbing**.
> - **Mandatory Form Prerequisites:**
>   1. [x] Update personal LinkedIn Experience to explicitly list **Founder & CEO at SceneFlow Studio** (`https://www.linkedin.com/in/brianeanderson1`).
>   2. [x] Publish the **SceneFlow Studio** LinkedIn Company Page pointing to `https://sceneflowai.studio` (`https://www.linkedin.com/company/sceneflow-studio`).
>   3. [x] Register an ElevenLabs account on **`brian@sceneflowai.studio`** *(completed Dec 7, 2026)*.
>   4. [x] Obtain EIN for `SceneFlow LLC` (`43-3328254`) and plug into [`src/config/legal/legalCopy.ts`](../src/config/legal/legalCopy.ts) *(push live to `https://sceneflowai.studio/legal` before clicking Submit)*.

> **Entity Details (Complete — Ready for Submission Once Live on Site):**
> - **Company Legal Name:** `SceneFlow LLC` *(Wyoming LLC, formed December 5, 2026)*
> - **Company Registration Number (EIN):** `43-3328254`
> - **Company Address:** `2900 W Anderson Ln, Ste C200 #3134, Austin, TX 78757, United States`
> - **Applicant LinkedIn URL:** `https://www.linkedin.com/in/brianeanderson1`
> - **Company LinkedIn URL:** `https://www.linkedin.com/company/sceneflow-studio`

---

## 1. Applicant & Company Profile (Live Feathery Form `#N5SXM9`)

| Field | Value |
| :--- | :--- |
| **Company Name** | SceneFlow Studio *(DBA: SceneFlow AI)* |
| **Company Legal Name** | `SceneFlow LLC` |
| **Website** | https://sceneflowai.studio |
| **Live Multi-Language Audio Showcase** | https://sceneflowai.studio/#production-examples |
| **Applicant Name & Title** | Brian Anderson, Founder & CEO |
| **Business Email & ElevenLabs Account Email** | `brian@sceneflowai.studio` *(must already have an ElevenLabs account registered before submitting)* |
| **Team Size** | < 5 (Eligible: under 25 employees) |
| **Stage & Business Model** | Pre-Seed · Multi-Tenant Generative AI Video SaaS Platform *(100% self-serve software product — not a one-off project, consultancy, or service agency)* |
| **Target Audience Compliance** | **Strictly adult creators & commercial businesses (18+)** — zero child-directed apps or under-18 target audiences |
| **Grant Badge Commitment** | Yes — we will prominently display the official **ElevenLabs Grants** attribution badge linking to ElevenLabs on `https://sceneflowai.studio` throughout the 12-month grant period |

---

## 2. Copy-Paste Application Pitch: What Are You Building & How Does It Use ElevenLabs?

### Short Summary (100 Words)
**SceneFlow Studio** (`https://sceneflowai.studio`) is a multi-tenant generative filmmaking and video SaaS platform for adult creators, podcasters, L&D teams, and independent agencies, taking users from concept to a continuity-locked 15-to-60+ minute master across **14 storefront locales** and **70+ dubbing languages**. ElevenLabs powers our core audio-first production stage—including multi-character dialogue and narration (`eleven_multilingual_v2` & `eleven_v3`) for our **Voiced Pre-Vis Animatic Firewall** (letting creators verify spoken timing and pacing *before* spending video GPU compute), **Character Voice Design**, **ElevenLabs Music** underscore stems, and **Stem-Separated Multilingual Dubbing**.

### Detailed Technical & Product Integration (250 Words)
Most generative video tools treat audio as an afterthought—forcing creators to burn hundreds of dollars on silent or mismatched 8-second video clips before discovering that dialogue cadence, emotional delivery, or story pacing fails.

**SceneFlow Studio is architected audio-first around ElevenLabs across four active software layers:**

1. **The Voiced Pre-Vis Animatic Firewall (`Production Stage`):** Before a subscriber spends credits on motion video rendering, SceneFlow synthesizes complete multi-character dialogue and scene narration via ElevenLabs (`eleven_multilingual_v2` and expressive `eleven_v3` audio-tag presets), automatically ducking musical underscore and anchoring visual shot durations directly to spoken audio timing (`anchoredTiming.ts`). Approving vocal performance in the Pre-Vis Animatic first eliminates costly video clip regenerations.
2. **Synthetic Character Voice Design (`Voice Design Studio`):** Using ElevenLabs Text-to-Voice (`/v1/text-to-voice/design` and `/v1/text-to-voice`), creators design bespoke, non-cloned character voices tailored to age, accent, and emotional tone—saving persistent ElevenLabs `voiceId` profiles in their Series Continuity Vault without celebrity or non-consensual voice impersonation risks.
3. **Original Underscore Generation (`ElevenLabs Music`):** Subscribers generate duration-locked instrumental and vocal underscore stems via ElevenLabs Music (`/v1/music`, `music_v1`) directly inside the multi-track scene audio mixer.
4. **70+ Language Stem-Separated Dubbing (`Screening Room` & Property Tours):** Our multi-track mixer synthesizes localized ElevenLabs dialogue tracks across 14 storefront locales and 70+ delivery languages while preserving ambient SFX and musical score stems for global YouTube channels and multinational L&D teams.

**Compliance & Attribution:** SceneFlow Studio is a commercial SaaS product built strictly for adult creators, filmmakers, and business teams (18+)—we do not build apps or content targeting children under 18. Upon acceptance, we will prominently display the **ElevenLabs Grants** badge on `https://sceneflowai.studio`.

---

## 3. Monetization Strategy & How the 33M-Character Grant Accelerates Scale

- **Commercial SaaS Monetization (Whop Merchant of Record Integrated):** SceneFlow is a multi-tenant software platform opening full self-serve checkout for our **January 2027 1.0 launch** (currently onboarding Founding Operators via Pre-Launch Access): `$9` Explorer Test Flight (`750` cr), `$29` Creator Starter PAYG (`2,000` cr), `$49/mo` Creator Studio (`4,500 cr/mo`), `$149/mo` Operator Pro (`10,000 cr/mo`, white-label client portals), `$599/mo` Agency Scale (`45,000 cr/mo`, 10 PM seats), plus `$25–$250` 12-month subscriber credit packs and 2-months-free annual billing.
- **Why the 33M-Character Grant Drives Sustained Post-Grant ElevenLabs Volume:** Because our **Voiced Pre-Vis Animatic** is the mandatory first creative milestone for every `$9` Explorer trialist and monthly studio subscriber—and every multi-chapter series multiplies character count across 70+ dubbed languages—the 12-month `33,000,000`-character grant lets us convert early creators and commercial studios into high-retention subscribers driving durable, paying ElevenLabs API consumption well beyond Year 1.

---

## 4. Reviewer Demo Links (Live Now on `sceneflowai.studio`)

- **Main Studio & 7-Language Dubbed Hero Trailers:** `https://sceneflowai.studio` (toggle audio languages in the hero player)
- **6 Playable Vertical Showcases:** `https://sceneflowai.studio/#production-examples`
- **Sample White-Label Client Storefront:** `https://sceneflowai.studio/showcase`
- **Studio Capabilities & Mixer Walkthroughs:** `https://sceneflowai.studio/#key-features`
- **SaaS Pricing & Continuity Vault Tiers:** `https://sceneflowai.studio/#pricing`

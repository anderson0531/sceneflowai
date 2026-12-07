# SceneFlow AI — Option A Grant Submission Playbook (Dec 3 → Dec 7, 2026)

> **OPTION A ENTITY STRATEGY (CLEAN `< 24 MONTH` GOOGLE START TIER + AGENCY FIREWALL):**
> - **New Pure-SaaS LLC (`SceneFlow LLC`)** — Wyoming LLC formed **December 5, 2026** (`0` months old → 100% eligible for **Google for Startups Start Tier `$2,000`** `< 24 mo` cutoff + full 5-year Scale AI window through 2031 + 1:1 KYB match with `sceneflowai.studio` and `LEGAL_SERVICE_NAME = 'SceneFlow Studio'`). Mailing address: `2900 W Anderson Ln, Ste C200 #3134, Austin, TX 78757, United States`.
> - **Existing `LifeFocus LLC` (`EIN 99-5087112`, formed Sept 23, 2024)** — kept 100% separate as your independent **White-Label Video Services** cash-bridge business (acting as "Customer #1" on SceneFlow's white-label `/intake` portal so `SceneFlow LLC` remains 100% pure SaaS software with zero agency disqualification risk).

> **DO NOT SUBMIT ANY GRANT APPLICATION BEFORE:**
> 1. `brian@sceneflowai.studio` is active and receives test email (zero `550` bounce).
> 2. GCP Billing Account balance is **`$0.00`**.
> 3. New LLC Articles of Organization + instant free IRS EIN (`CP 575`) are issued (**~Dec 4–7**).
> 4. [`src/config/legal/legalCopy.ts`](../src/config/legal/legalCopy.ts) and footer on `https://sceneflowai.studio` are updated to the new LLC name, EIN, and formation date and live on Vercel.

---

## Phase 0: Complete TODAY (Nov 19 – Dec 2 · $0 Cost)

1. **Personal LinkedIn Profile**: Verify your **Experience** section explicitly lists **Founder & CEO at SceneFlow AI** (mandatory check on ElevenLabs live Feathery form `#N5SXM9`).
2. **SceneFlow AI LinkedIn Company Page**: Create/polish `https://www.linkedin.com/company/...` pointing to `https://sceneflowai.studio` (mandatory `COMPANY LINKEDIN URL*` on ElevenLabs).
3. **Verify Name & State Availability**: ~~Check `SceneFlow Studio, LLC`~~ → Completed: **`SceneFlow LLC`** active in Wyoming (Dec 5, 2026).
4. **Regenerate Pitch Deck PDF After Dec 4** (optional 5-min polish): Update entity footer in [`docs/SceneFlow_AI_Pitch_Deck_2027.pdf`](./SceneFlow_AI_Pitch_Deck_2027.pdf) to `SceneFlow LLC` and replace Slide 5's legacy `"Audio, Stills & Clips Agents"` phrase with `"Autonomous Production Agent"`.

---

## Phase 1: Day 1 — Thursday, December 3, 2026

1. **Pay GCP Past-Due Balance**: Clear `018BC7-19AC32-7CE0EE` to **`$0.00` balance due** and confirm zero payment-declined banners.
2. **Restore `brian@sceneflowai.studio` & Secondary `@sceneflowai.studio` Mailbox**: Send test inbound emails from a personal account to confirm zero bounce.
3. **Form the New LLC Online (`SceneFlow LLC`)** *(Completed Dec 5, 2026 — Wyoming via Bizee)*:
   - **Recommended Lowest-Cost / Cleanest Option:**
     - **Bizee (`bizee.com`) — Wyoming LLC (`~$104` total, `$60/yr` renewal)** or **Florida LLC (`$125` total, `$138.75/yr` renewal)** — `$0` service fee + 1 yr free Registered Agent (decline all paid upsells during checkout!).
     - **Alternative Premium Privacy Option:** **Northwest Registered Agent (`northwestregisteredagent.com`)** — `$39` + state fee (`~$143` WY / `$164` FL), includes 1 yr Registered Agent + private business address with zero data resale.
     - **Direct State Filing (No Service):** Florida Sunbiz (`dos.fl.gov/sunbiz`, `$125`) if using your own FL street address.
     - *(Avoid Delaware LLC unless raising institutional VC immediately — Delaware charges a mandatory `$300/yr` franchise tax even at `$0` revenue.)*
4. **Verify Live Reviewer Demo URLs (Incognito Browser)** once Vertex is restored:
   - `https://sceneflowai.studio/#production-examples`
   - `https://sceneflowai.studio/#key-features`
   - `https://sceneflowai.studio/TheWhiteCityCurrent`
   - `https://sceneflowai.studio/s/series/cb7cc9e663a87a074e37c62636ef8c00`
   - `https://sceneflowai.studio/blueprint/share/5GDScu72NC7SWo1ioPMwzUxTg9KM2joz`
   - `https://sceneflowai.studio/share/script-resonance/_uHqaPHdsD0ZfdJoEwtnHBi4DiAJBW9s`

---

## Phase 2: Day 2–4 — Dec 4–7 (Immediately Upon LLC Approval)

1. **Get Free Instant IRS EIN (`$0`, 5 minutes)**:
   - Apply directly at `https://www.irs.gov/businesses/small-businesses-self-employed/apply-for-an-employer-identification-number-ein-online` (Mon–Fri 7am–10pm ET). Download the instant **CP 575 PDF**.
2. **Update Website Legal Entity (2 minutes)**:
   - Update [`src/config/legal/legalCopy.ts`](../src/config/legal/legalCopy.ts) and footer strings with the new LLC name, new EIN, formation date, and registered address, then push to `main` so Vercel updates `https://sceneflowai.studio` before submitting any application.
3. **Register ElevenLabs Workspace on `brian@sceneflowai.studio`**:
   - Sign up at `https://elevenlabs.io/app/sign-up` using `brian@sceneflowai.studio` **before** submitting the grant form.
4. **Create Clean GCP Billing Account for `SceneFlow LLC`**:
   - After clearing `018BC7-19AC32-7CE0EE` to `$0.00`, create a fresh Google Payments Profile + Billing Account for `SceneFlow LLC` (new EIN + Mercury/Relay card) with `brian@sceneflowai.studio` as `roles/billing.admin` and link `sceneflowai-2d3e6` inside the `sceneflowai.studio` org.
5. **Run L4 GPU Verification Render (NVIDIA Pre-Check)**:
   - Run `./scripts/deploy-ffmpeg-renderer.sh --gpu` + one 4K master test render, confirm `h264_nvenc (NVIDIA L4 GPU)` in Cloud Run logs, and plug the measured speedup into [`docs/NVIDIA_INCEPTION_APPLICATION.md`](./NVIDIA_INCEPTION_APPLICATION.md) and Slide A.
6. **Submit Non-Dilutive Programs (Est. Approvals Mid-Dec 2026)**:
   1. **NVIDIA Inception** (`https://programs.nvidia.com/phoenix/application`) — copy from [`docs/NVIDIA_INCEPTION_APPLICATION.md`](./NVIDIA_INCEPTION_APPLICATION.md) + upload updated pitch deck PDF (with Slides A & B from [`docs/NVIDIA_INCEPTION_SUBMISSION.md`](./NVIDIA_INCEPTION_SUBMISSION.md)).
   2. **ElevenLabs Startup Grants** (`https://elevenlabs.io/grants-application`) — copy from [`docs/ELEVENLABS_STARTUP_GRANT_APPLICATION.md`](./ELEVENLABS_STARTUP_GRANT_APPLICATION.md) (one-shot `33,000,000`-char grant; 12-month clock starts on activation, so time submission to align with active Wave 1 / self-serve audio usage).
   3. **Google for Startups Cloud Program — Start Tier (`$2,000`)** (`https://cloud.google.com/startup`) — copy from [`docs/GOOGLE_STARTUP_APPLICATION.md`](./GOOGLE_STARTUP_APPLICATION.md). Freeze heavy batch renders during the 5–10 business day review window.
   4. **Microsoft for Startups Founders Hub** (`https://startups.microsoft.com`) — free zero-equity backup for Azure + OpenAI API credits (`$1K → $5K → $25K+`).

---

## Phase 3: Mid-December 2026 (Once NVIDIA Inception Approves)

- Activate **NVIDIA Inception Partner Cloud Perks** inside the Inception portal:
  - Apply for **Google Cloud Scale / AI-First Partner Pathway** via NVIDIA Inception partnership.
  - Apply for **AWS Activate via NVIDIA Inception Org ID** + **NVIDIA NIM** developer credits.
- Add the **"ElevenLabs Grants"** attribution badge to `sceneflowai.studio` upon ElevenLabs approval.
- Open **Wave 1 Paid Launch Cohort (Jan 2027)** via `/admin/access` (10–15 Founding Operators) → confirm first Whop settlement hits bank → unlock Wave 2 & self-serve checkout.

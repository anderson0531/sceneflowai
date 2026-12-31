# SceneFlow AI — FY 2027 Master Operational Playbook

> **Playbook Horizon:** Pre-Launch Sprint (Dec 29–31, 2026) → FY 2027 (Jan 1 – Dec 31, 2027)  
> **Unified Strategy:** **Cash-Fortress Q1 → Profit-Funded Global Multi-Language Media Ramp (Q2–Q4)** combining (1) Hub-and-Spoke YouTube Network (`60K` India/Global Hub + `4` Phased Regional Spokes), (2) Compliant VSP Outbound B2B Email (`12 → 60` warmed inboxes), (3) 4-Tier Affiliates (`35%` Credit-Back + Whop `40%` Kit + MRR-Only recurring), (4) Gemini 4 Neon Support/Engineering Automation, and (5) Accelerating 2027 Google AI Releases.  
> **Companion Simulations:** V1 Baseline & Stress Tests · V2 Viral/Email/Affiliates · V3/V4 YouTube Network

---

## 1. Year-1 North Star Scorecard & Operating Circuit Breakers

By proving unit economics and profitability in H1 (Jan–Jun 2027), SceneFlow reaches **`$103K/mo` (`$1.24M` run-rate) and `+$33.7K/mo` EBITDA by June 30** — unlocking a strategic fork in **July 2027**: stay **100% Bootstrapped (Track A)** or raise a **high-leverage `$2.5M` Institutional Seed Round at `$16M` post-money (`15.6%` dilution)** that simultaneously unlocks **`$350,000` in Google for Startups AI-First Scale Credits (`$250K` Yr1 + `$100K` Yr2)** and scales H2 to a **`$10.6M` Exit Run-Rate & `673K` Global YouTube Network (Track B)**:

| North Star Metric (FY 2027) | **Track A: Bootstrapped** *(0% Dilution · Profit-Gated)* | **Track B: July `$2.5M` Seed** ★ *Recommended Category-Capture* | Track B Downside *(Stress Test)* |
| :--- | ---: | ---: | ---: |
| **FY 2027 Total Recognized Revenue** | `$2,025,558` | **`$3,137,351`** *(+55%)* | `$2,200,192` |
| **Dec Exit Base ARR (`Total Run-Rate`)** | `$2.85M` (`$5.96M/yr`) | **`$5.20M` (`$10.61M/yr`)** | `$3.56M` (`$7.24M/yr`) |
| **FY 2027 GAAP Gross Margin (`Jan → Dec`)** | `72.8%` (`48.4% → 77.0%`) | **`72.5%`** (`48.4% → 76.5%`) | `71.0%` |
| **FY 2027 GAAP EBITDA (`Cash EBITDA w/ Credits`)** | `$812,579` (`$823,328`) | **`$516,316` (`$777,065`)** | `-$140,225` (`+$120,524`) |
| **Ending Bank Cash (Dec 2027)** | `$860,226` | **`$3,677,297`** *(+$1.18M above raise!)* | `$2,951,785` |
| **Ending Active SaaS Subs (`B2B / Enterprise`)** | `2,447` (`1,052` B2B / `0` Ent) | **`4,092` (`1,773` B2B / `24` Ent)** | `2,726` (`1,220` B2B / `17` Ent) |
| **Ending Global Owned YT Subs (`Non-India`)** | `325,670` (`220,078`) | **`673,153` (`502,364`)** | `625,248` (`466,555`) |
| **Google Cloud Credits Unlocked & Used in FY27** | `$1,250` (`$2K` Start Tier) | **`$251,250`** *(`$250K` AI-First Scale!)* | `$251,250` |
| **Implied Dec 2027 Founder Equity Value** | `~$28.5M` (`100%` of `10x` ARR) | **`$52M–$66M`** *(`84.4%` of `$62M–$78M` Series A)* | `~$36M` (`84.4%`) |

```mermaid
flowchart LR
    P0["Pre-Launch (Dec 29-31): Cash Floor, Whop, Spoke 1, 12 Email Inboxes Warmup"] --> S1["Stage 1 (Q1: Jan-Mar): Cash-Fortress, 2 YT Channels, 25% Trailer Tests, B2B Email Launch"]
    S1 -->|"Gate: EBITDA > $0, Cash >= $20K"| S2["Stage 2 (Q2: Apr-Jun): 4 YT Channels, $103K/mo Rev, DE C-Corp + Seed Data Room"]
    S2 -->|"July 15 Fork: Close $2.5M Seed + $350K Google AI Scale Credits"| S3["Stage 3 (Q3: Jul-Sep): 6 YT Channels, 14-Person Team, Enterprise AEs, 60s Omni GA"]
    S3 -->|"Gate: 1,650+ Subs, 294K+ YT Subs"| S4["Stage 4 (Q4: Oct-Dec): Double Holiday Super-Cycle, Veo 4 4K, $10.6M Run-Rate, 673K YT Subs"]
```

### The 5 Non-Negotiable Operational Circuit Breakers

| Breaker | Trigger Condition | Automatic Action Required |
| :--- | :--- | :--- |
| **1. Liquidity Floor** | Unrestricted Bank Cash (excl. `28%` Tax Vault) drops `< $12,000` or `< 3x` Fixed OpEx | Freeze paid media ramp & reduce next-month spend `-15%` until cash clears floor |
| **2. YouTube Trailer Kill-Switch** | Unlisted Trailer `30s View Rate < 30%`, `CPS > 1.5x` target (`$2.00` US / `$0.65` ES-PT-AR), or Ep. 1 `AVD < 35%` | Pause ad set immediately; re-cut first 5 seconds of trailer before spending another `$1` |
| **3. Vertex `429` Viral Guard** | [`opsMonitorRunner.ts`](../src/lib/monitoring/opsMonitorRunner.ts) logs `>= 8` Vertex `429` errors in 15 min | Flip `VERTEX_PRIORITY_PAYGO=true` in Vercel for `24–72 hrs` (recovers `>6x` ROI during spikes) |
| **4. Affiliate Margin Shield** | Any affiliate campaign configuration or payout audit | Enforce **Base SaaS MRR & `$49` Kit ONLY** — *never* pay recurring commissions on wholesale `$25/$100/$250` compute packs! |
| **5. Cold Email Deliverability** | Google Postmaster / Instantly spam complaint rate `>= 0.25%` or bounce rate `>= 3%` | Pause affected secondary domain immediately; rotate in warmed standby domain; never touch `sceneflowai.studio` |

---

## 2. Pre-Launch Sprint Checklist (Dec 29 – Dec 31, 2026)

Execute these **8 foundational actions** before January 1 so every Q1 flywheel starts cleanly on Day 1:

- [ ] **Finance & Tax Firewall:** Open **3 sub-accounts** inside Mercury/Relay for `SceneFlow LLC` (`EIN 43-3328254`): **(1) Operating Checking**, **(2) `28%` IRS Quarterly Tax Vault**, and **(3) Deferred Revenue Reserve** (tracks annual prepays & 12-mo credit pack obligations).
- [ ] **Whop Production Verification:** Confirm all live [`tierCatalog.ts`](../src/lib/billing/tierCatalog.ts) plan IDs (`biz_1etvaX6N4hnMyb`), Tax Remittance ON, Whop `40%` Affiliate ON for the `$49` Business-in-a-Box Kit, and verify **Indian 3DS / UPI card acceptance** on `$9` Explorer and `$29` PAYG.
- [ ] **Create Spoke 1 YouTube Brand Account (`SceneFlow Cinema`):** Set up under `sceneflowai.studio` Google Workspace org; bind **both** your existing `60K` Hub (`SceneFlow Originals`) and `SceneFlow Cinema (US)` inside SceneFlow's Series Studio publishing settings ([`youtubeClient.ts`](../src/lib/publish/youtubeClient.ts)).
- [ ] **Start 21-Day Cold Email Domain Warmup (CRITICAL LEAD TIME):** Buy **4 lookalike secondary domains** (e.g., `trysceneflow.com`, `sceneflowpro.io`, `getsceneflowstudio.com`, `sceneflowvsp.co`), provision **12 Google Workspace/M365 mailboxes** (`3`/domain), configure SPF/DKIM/DMARC, and enable Instantly/Smartlead automated warmup today (ready to send live **Jan 18**).
- [ ] **Submit & Track All 4 Non-Dilutive Credit Applications:** Confirm live submissions for **Google for Startups (`$2K` Start Tier → Scale AI path)**, **ElevenLabs Startup Grants (`33M` chars)**, **NVIDIA Inception**, and **Microsoft Founders Hub**; set GCP billing alerts at `25%/50%/75%/90%` + `$50` non-credit SKU alert ([`GOOGLE_STARTUP_POST_APPROVAL_PLAN.md`](../docs/GOOGLE_STARTUP_POST_APPROVAL_PLAN.md)).
- [ ] **Activate Production Ops Monitoring:** Confirm Gmail API OAuth (`support@sceneflowai.studio`), Vercel Log Drain webhook, and Daily Digest alerts to `brian@sceneflowai.studio` via [`OPS_SUPPORT_MONITORING_SETUP.md`](../docs/OPS_SUPPORT_MONITORING_SETUP.md).
- [ ] **Publish the `$49` Whop Business-in-a-Box Kit:** Export the 5 Notion/PDF modules ([`WHOP_VIDEO_BUSINESS_KIT_BLUEPRINT.md`](../docs/WHOP_VIDEO_BUSINESS_KIT_BLUEPRINT.md)) with VIP invite links to `/founding-operators`.
- [ ] **Prepare 5 Vertical 15-Sec Cinema Demo GIFs:** Export crisp looping clips for Family Memoir, 4K Property Tour, White-Label Agency Portal, Bilingual Safety SOP, and *The White City Current* for emails and landing pages.

---

## 3. Stage 1 — Q1 2027: Cash-Fortress, Product Proof & Trailer Validation (Jan – Mar)

> **Stage 1 Objective:** Lock a `$12K–$15K` liquidity cushion, clear Whop Payout #1, turn GAAP EBITDA positive in March, launch B2B outbound email, activate the `60K` Hub + clean `SceneFlow Cinema` US spoke, and prove `<$1.60` US Trailer Cost-Per-Sub before adding fixed channel headcount.

### Month 1 — January 2027 *(Wave 1 Launch & Warmup)*
> **Targets:** `55` Active Subs (`34` B2B / `21` B2C) · `61.6K` YT Subs (`13.9K` Non-IN) · `12` Email Inboxes · `21` Affiliates · **`$11,495` Rev** · `48.4%` GM · `$450` YT Promo / `$1,350` Retarget · **`-$4,894` EBITDA** · **`$11,686` End Cash** · `47` Tickets (`3.5` L3 hrs)

- **Product & Google AI:**
  - Submit Vertex AI allowlists for **Audio Reference Conditioning (`gemini-omni-1.2-flash`)** and **Film-Production RAI (`personGeneration: allow_all`)** on `sceneflowai-2d3e6`.
  - Ship **720p Draft → Multi-Turn Edit (`previous_interaction_id`) → 1080p/4K Upscale** UX to cut user retake burn immediately.
  - Wire server-side **Meta CAPI / Google Ads conversion events** inside [`whopReconcile.ts`](../src/lib/billing/whopReconcile.ts) so retargeting attribution never breaks across Whop checkout.
- **YouTube Hub-and-Spoke & Content:**
  - Publish **3 pilot episodes** on the `60K` Hub (*The White City Current* Ep. 1, a 30-min Smart TV Space/History Doc, and a 9-min *"How I Built a `$599` Family Memoir in 90 Minutes"* breakdown); check 24-hr CTR (uncheck *"Publish to subscriptions feed"* on Ep. 2–3 if CTR `< 3.5%`).
  - Publish Ep. 1–2 on **Spoke 1 (`SceneFlow Cinema` US)** seeded with Hour-1 US/UK clicks from LinkedIn, Reddit, and Founding Operators.
  - Upload **2 Unlisted 75s Series Trailers** and run a controlled **`$450` Google Ads In-Feed test** (`$270` US/UK, `$90` ES, `$90` PT).
- **B2B Email & Affiliates:**
  - Close **15 Founding Operator Charters (`$299`)** + push **5–8 Annual Prepaid Operator Pro (`$1,490`)** upgrades via `/admin/access` Wave 1.
  - **Jan 18 (Warmup Complete):** Launch first compliant B2B email batch (`7,680` emails/mo across 12 inboxes) targeting **US Wedding & Family Portrait Photographers** with the `$599` Family Legacy upsell angle (zero BizOpp language).
  - Recruit initial `15–20` Whop Marketplace affiliates for the `$49` Kit + `20%` Base-MRR recurring tail.
- **Ops & Finance:** Confirm **Whop Payout #1 settles** into `SceneFlow LLC` checking before lifting `PRELAUNCH_ACCESS_ONLY=true`; fund the `28%` Tax Vault.
- **Jan Go/No-Go Milestone:** Whop Payout #1 cleared, `>= $11K` cash balance maintained, `>= 15` Founding Operators active, and first B2B email positive replies flowing.

### Month 2 — February 2027 *(Self-Serve Open & Gemini Neon Support Launch)*
> **Targets:** `120` Active Subs (`71` B2B / `48` B2C) · `64.2K` YT Subs (`15.7K` Non-IN) · `16` Email Inboxes · `31` Affiliates · **`$24,307` Rev** · `54.0%` GM · `$950` YT Promo / `$2,850` Retarget · **`-$406` EBITDA** *(near breakeven!)* · **`$22,228` End Cash** · `88` Tickets (`6.1` L3 hrs)

- **Product & Google AI:**
  - Ship **Gemini 4 Neon L1/L2 Support & Triage Bot** connected to `support@sceneflowai.studio`, in-app diagnostic error dumps, and Vercel Log Drain (target `>= 72%` L1 auto-resolution + `< 2 hr` P1 bug PR drafts).
  - Extend **Phase 1B VLM Continuity Auto-Flagger** from stills to `720p` draft video clips (`-8%` retake waste).
  - Highlight **`$29` One-Time Creator Starter PAYG** prominently on Indian visitor landing pages to eliminate RBI recurring card friction.
- **YouTube Hub-and-Spoke & Content:**
  - Publish **4 series episodes + 4 breakdowns + 12 `9:16` Shorts** across the `60K` Hub and `SceneFlow Cinema` US; add **Hindi (`HI`) MLA audio track** to Hub episodes.
  - Double Unlisted Trailer test to **`$950`** (`$570` US/UK, `$190` ES, `$190` PT) using the highest-AVD trailer cut from January.
- **B2B Email & Affiliates:**
  - Close remaining **10 Founding Operator Charter seats** (`25/25` cap filled!).
  - Scale outbound email to **16 inboxes (`10.2K` emails/mo)** adding **Vertical #2: US Real Estate Photographers & Drone Operators** (*"`$299` 4K bilingual listing cinema tours from existing photos"*).
  - Wire **Gemini 4 Neon Inbox Copilot** to classify B2B email replies and draft vertical-matched sample responses in `< 3 minutes`.
  - Launch **Tier 1 Creator Affiliate Portal** with default **`35%` Credit-Back** vs. `25%` Base-MRR cash choice.
- **Ops & Finance:** Capture **5 real Founding Operator video testimonials / sample deliverables**; verify ElevenLabs `33M`-char grant activation + display ElevenLabs Grants badge on homepage.
- **Feb Go/No-Go Milestone:** Monthly EBITDA reaches near-breakeven (`>= -$1,000`), cash crosses `$20K`, Gemini Neon resolves `>= 72%` of tickets autonomously.

### Month 3 — March 2027 *(GAAP Profitability & Stage 2 Gate Review)*
> **Targets:** `186` Active Subs (`104` B2B / `81` B2C) · `67.2K` YT Subs (`17.6K` Non-IN) · `20` Email Inboxes · `43` Affiliates · **`$37,904` Rev** · `58.3%` GM · `$950` YT Promo / `$2,850` Retarget · **`+$5,567` EBITDA** *(Profitable!)* · **`$31,869` End Cash** · `123` Tickets (`8.3` L3 hrs)

- **Product & Google AI:**
  - Integrate **Gemini Omni 1.5 Flash (`30s` continuous dialogue takes, `-16%` video COGS)** and **Lyria 3 Pro GA** full-scene scoring via [`modelReleaseAnalyzer.ts`](../src/lib/models/modelReleaseAnalyzer.ts).
  - Ship **1-Click "Directed with SceneFlow Studio" End-Card + Auto-Tagged Affiliate Link** on Explorer/Express/Studio exports (removable on Pro/Agency).
  - Ship **1-Click `$19/mo` Pause-to-Vault** retention flow inside Billing Cancel modal.
- **YouTube Hub-and-Spoke & Content:**
  - Compile first **45–60 min `(Full Movie)` Cut** from Q1 episodes on both `60K` Hub and `SceneFlow Cinema` US; fire Hour-1 **YouTube Hype** launch alerts to Series Premiere Hub subscribers (`/s/series/[token]`).
  - Publish dedicated *"How Indian English-Speaking Agencies Deliver `$599` US/UK Films Using White-Label Portals"* case study on the `60K` Hub.
- **B2B Email & Affiliates:**
  - Scale outbound email to **20 inboxes (`12.8K` emails/mo)** adding **Vertical #3: Boutique Local Marketing & Video Agencies**; engage a **part-time SDR / Inbox Responder (`$2,000/mo`)** as positive replies exceed `85/mo`.
  - Launch **Tier 3 VSP "Co-Op Territory" Referral Bounty** (`$150` cash + `10,000` credits per retained non-competing Pro referral).
- **Ops & Finance:** Run formal **Stage 1 → Stage 2 Gate Audit**; submit **NVIDIA Inception → Google Cloud AI Partner `$100K` Credit Track** & **FastSpring B2B Backup MoR** application (`91.8%` ready per [`FASTSPRING_READINESS_BASELINE.md`](../FASTSPRING_READINESS_BASELINE.md)).
- **Q1 Stage Gate (Unlock Stage 2):** `EBITDA > $0` (`+$5.6K`), Bank Cash `>= $20K` (`$31.9K`), `>= 100` B2B studios, US Trailer CPS `<= $1.60` & Ep. 1 AVD `>= 40%`.

---

## 4. Stage 2 — Q2 2027: Ignite the 4-Channel Hub-and-Spoke Flywheel (Apr – Jun)

> **Stage 2 Objective:** Launch Spanish & Portuguese Sister Channels, ramp geo-ringfenced YouTube Trailer promos to `45%` of paid spend, integrate Nano Banana 3.5 + Omni 2.0 Native 70-Lang Lip-Sync, activate FastSpring backup MoR, and make Hire #1 (Bilingual Customer & Agency Success).

### Month 4 — April 2027 *(Spoke 2 `Español` Launch & Charter Renewals)*
> **Targets:** `263` Active Subs (`140` B2B / `120` B2C) · `73.3K` YT Subs (`21.9K` Non-IN) · `24` Email Inboxes · `56` Affiliates · **`$54,233` Rev** · `61.6%` GM · `$2,360` YT Promo / `$2,884` Retarget · **`+$12,808` EBITDA** · **`$50,418` End Cash** · `162` Tickets (`10.4` L3 hrs)

- **Product & Google AI:**
  - Ship **Nano Banana 3.5 (Zero-Drift 3D-Consistent Multi-Angle Identity & Relighting)** -> Continuity Vault v2 (`-20%` total retake waste).
  - Execute smooth **Day-90 Founding Charter → `$119/mo` Locked Pro** auto-renewal for Jan cohort (`>= 75%` target retention).
  - Deploy **India PPP Base Creator Express Tier (`~$18/mo`, USD-anchored compute credits)** gated by payment-card BIN.
- **YouTube Hub-and-Spoke & Content:**
  - **Launch Spoke 2: `SceneFlow Español`** (`ES` Brand Account) with native Spanish thumbnails, titles, and dubbed Q1 backlog episodes (*Abuelos* Legacy Memoirs + Sci-Fi/Doc episodes).
  - Hire **Part-Time Multilingual Packaging & Shorts Editor (`$1,500/mo`)** to manage native titles, thumbnails, and `9:16` Shorts across 3 channels.
  - Ramp geo-ringfenced Unlisted Trailer budget to **`$2,360/mo`** (`42%` NA, `26%` ES, `18%` PT prep, `9%` EU, `5%` IN).
- **B2B Email & Affiliates:**
  - Scale email to **24 inboxes (`15.4K` emails/mo)**; launch **Spanish-language B2B cold email pilot** targeting US Hispanic & Mexican wedding/event studios.
  - Onboard **3 mid-tier AI Newsletters / YouTube AI reviewers** (Tier 4 Super-Affiliates at `25%` Base-MRR + custom `500`-credit promo codes).
- **Ops & Finance:** Pay **Q1 IRS Estimated Quarterly Tax (Due Apr 15)** directly from the `28%` Tax Vault; purchase **E&O + Cyber Liability Insurance (`~$2.5K/yr`)** and finalize mandatory timestamped **Client Likeness & Voice Consent Checkbox** in `/intake` (BIPA/GDPR compliance).

### Month 5 — May 2027 *(Spoke 3 `Brasil` Launch & Automated Cutdowns)*
> **Targets:** `363` Active Subs (`187` B2B / `171` B2C) · `81.4K` YT Subs (`27.7K` Non-IN) · `29` Email Inboxes · `73` Affiliates · **`$75,645` Rev** · `64.8%` GM · `$3,257` YT Promo / `$3,980` Retarget · **`+$23,594` EBITDA** · **`$80,574` End Cash** · `217` Tickets (`13.1` L3 hrs)

- **Product & Google AI:**
  - Upgrade text/director surfaces to **Gemini 4.2 Neon/Hydrogen (Sparse Attention, `-38%` token COGS)** + **Series Bible Context Cache v2**.
  - Ship **1-Click "9:16 Behind-the-Scenes Breakdown" Auto-Cut** so every creator film outputs a high-CTR vertical teaser for TikTok/Reels/Shorts.
  - Launch **Viral View Bounty Program** (`$250` cash + `25K` credits per verified `100K`-view tagged SceneFlow production).
- **YouTube Hub-and-Spoke & Content:**
  - **Launch Spoke 3: `SceneFlow Brasil`** (`PT` Brand Account) targeting Brazil's high-velocity `18–35` creator & boutique agency market (`$0.29` target net cost/sub).
  - Ramp Unlisted Trailer promos to **`$3,257/mo`** across 4 active channels (`Hub`, `Cinema US`, `Español`, `Brasil`).
- **B2B Email & Affiliates:**
  - Scale email to **29 inboxes (`18.6K` emails/mo)** adding **Vertical #4: Corporate L&D Consultants & Safety Trainers** (bilingual OSHA/SOP angle) + **UK/AU corporate B2B lists**. *(Skip Canada & Germany cold email per CASL/UWG!)*
- **Ops, Finance & Seed Prep (Track B):**
  - Retain **fractional SaaS CPA (`$1,500/mo`)** to maintain monthly ASC 606 Deferred Revenue & credit-breakage schedules; track Google `$100K` Partner credit approval.
  - **Begin July Seed Preparation (May 15):** Assemble **Institutional Seed Data Room** (Jan–May cohort retention curves, B2B LTV:CAC `>6x`, Operator GMV ledger, Vertex/Omni cost deflation proof, 60K→81K YT network metrics) and shortlist **25 AI-focused Seed VCs** (targeting `$2.5M` on `$15M–$18M` post-money).
  - Initiate **Wyoming LLC → Delaware C-Corp statutory conversion** with startup counsel (standard institutional VC prerequisite; completes cleanly in 3–4 weeks so July wire never stalls!).

### Month 6 — June 2027 *(Omni 2.0 Lip-Sync Breakthrough, FastSpring Backup & Hire #1)*
> **Targets:** `494` Active Subs (`247` B2B / `239` B2C) · `92.3K` YT Subs (`35.6K` Non-IN) · `33` Email Inboxes · `91` Affiliates · **`$103,015` Rev** *(`$100K/mo` milestone!)* · `67.4%` GM · `$4,494` YT Promo / `$5,493` Retarget · **`+$33,711` EBITDA** · **`$121,054` End Cash** · `289` Tickets (`16.3` L3 hrs)

- **Product & Google AI:**
  - Integrate **Gemini Omni 2.0 Preview (Native 70-Language Lip-Sync)** -> **1-Click Native Lip-Synced Global Dubbing** (slashes 3P ElevenLabs/dubbing share by `32%` and creates an explosive viral demo!).
  - Activate **FastSpring Secondary B2B Merchant of Record** for `$499/mo` Agency Scale, annual plans, and PO/invoicing (eliminates single-MoR Whop dependency!).
  - Wire automated **Vertex `429` Priority PayGo Auto-Escalation** alert/toggle inside Ops Monitor.
- **YouTube Hub-and-Spoke & Content:**
  - Drop flagship **"1 Film, 7 Lip-Synced Languages in 10 Minutes"** showcase across all 4 channels simultaneously (`$4,494/mo` geo-ringfenced trailer promos).
  - Cross **`90K+` total YT subs (`35K+` Non-India)** — unlocking Stage 3 expansion.
- **B2B Email & Affiliates:**
  - Scale email to **33 inboxes (`21.1K` emails/mo)**; upgrade fractional SDR to **Dedicated Full-Time Inbound/Outbound Closer (`$4,200/mo`)** as positive replies cross `150/mo`.
  - Reach **`90+` active converting affiliates** across Tiers 1–4.
- **Ops, Finance, Hiring & Seed Process (Track B):**
  - **Hire #1 — Bilingual (`EN`/`ES`) Customer & White-Label Agency Success Specialist (`$3,800/mo`):** Takes over live `$499/mo` Agency onboarding calls, custom-domain DNS setup, Whop dispute defense, and bereavement/memorial L3 escalations!
  - Pay **Q2 IRS Estimated Quarterly Tax (Due Jun 15)** from the `28%` Tax Vault.
  - **Run Focused 4-Week Seed Partner Sprint (Jun 1 – Jun 30):** Complete **Delaware C-Corp conversion & 83(b) election** (`~$12K` legal); pitch 25 Seed VCs on live **`$103K/mo` (`$1.24M` ARR) + profitable (`+$33.7K` pre-legal EBITDA)** June metrics; sign clean **Term Sheet (`$2.5M` @ `$16M` post-money)** by June 30!
- **Q2 Stage Gate (Unlock Stage 3 / Track B Seed Close):** Monthly revenue crosses `$100K/mo`, core EBITDA `>= $25K/mo`, Non-India YT subs `>= 35K`, FastSpring live, Hire #1 onboarded, and Seed Term Sheet signed (if electing Track B).

---

## 5. Stage 3 — Q3 2027: Global 6-Channel Media Scale & Autonomous Director (Jul – Sep)

> **Stage 3 Objective:** Expand YouTube Trailer allocation to `56%` of paid media, launch MENA (`AR`) & EU/APAC spokes, ship Autonomous Script-to-Rough-Cut Director & 60s Omni 2.0 GA scenes, cross `1,000+` SaaS subs & `500+` B2B studios, and make Hire #2 (Senior Full-Stack / Vertex AI Engineer).

### Month 7 — July 2027 *(Seed Round Close `$2.5M`, `$350K` Google AI Scale Unlock & Spoke 4 `MENA`)*
> **Track A (Bootstrapped):** `650` Subs (`317` B2B) · `109.5K` YT · `$135K` Rev · `$50.3K` EBITDA · `$175.8K` Cash  
> **Track B (July `$2.5M` Seed):** **`759` Subs (`368` B2B / `2` Ent)** · **`136.1K` YT (`70.7K` Non-IN)** · `55` Inboxes · **`$162,843` Rev** · `$22.7K` YT Promo / `$19.3K` Retarget · `-$64.5K` GAAP EBITDA *(2-mo growth invest)* · **`$2.60M` End Cash**

- **Track B Seed Closing & Cloud Unlock (Execute July 1 – July 15):**
  - **Close `$2.5M` Seed Wire (`~$2.47M` net)** into DE C-Corp treasury account (`4.5%+` Mercury Treasury yield on idle reserves!).
  - **Immediately Submit Google for Startups Scale AI-First Upgrade** with verified Seed closing docs -> unlocks **`$350,000` Cloud Credits (`$250K` Yr1 + `$100K` Yr2) + `$12K` Enhanced Support + Dedicated Google CE & Veo 4 / Omni 2.5 Trusted Tester EAP**!
  - **Post-Seed Immediate Hiring Wave (`Jul–Aug`):** Onboard **3 Senior Engineers + Product Designer (`$42K/mo`)**, **Head of Growth + Performance Marketer + Partnerships Director (`$21K/mo`)**, **3 Regional B2B Account Executives + 2 SDRs (`$18.5K/mo`)**, **Multilingual Showrunner + 2 Editors (`$11.5K/mo`)**, and **Head of CS + 2 Regional Bilingual Support Specialists (`$14.5K/mo`)**.
- **Product & Google AI:**
  - Integrate **Gemini 4.5 Autonomous Agentic Reasoning** -> ship **1-Click "Script-to-Rough-Cut" Episode Director** (major Explorer -> Paid conversion inflection: `17%+`!).
  - Launch **Interactive Public Showcase Gallery (`/showcase`)** with **"Clone This Blueprint Style (`$9` Explorer)"** CTAs; enable **Vertex Priority PayGo** reliability buffer on Track B so viral surges have `0%` `429` errors.
- **YouTube Hub-and-Spoke & Content:**
  - **Launch Spoke 4: `SceneFlow العربية` (MENA — UAE/KSA Focus)** featuring Luxury Villa Cinema Tours & Family Heritage dramas.
  - Ramp Geo-Ringfenced YT Trailer promos (`$7.7K/mo` Track A | **`$22.7K/mo` Track B** across all 7 global lanes simultaneously).
  - Cross **`100,000–136,000` Total Network YouTube Subscribers!**
- **B2B Email, Enterprise Sales & Affiliates:**
  - Scale outbound email (`37` inboxes Track A | **`55` inboxes Track B**) adding **Vertical #5: Funeral Directors, Hospice & Senior Living Concierges**; Track B AEs launch direct **Enterprise (`$1,800/mo`)** outreach to multi-office Real Estate Brokerages & Senior Living chains.
  - Run **Summer Creator Film Contest (`$5,000` cash + `500K` credit prize pool)** tagged `#MadeWithSceneFlow`.

### Month 8 — August 2027 *(Neural 4K Upscaling & NVIDIA Inception Offloading)*
> **Targets:** `850` Active Subs (`403` B2B / `430` B2C) · `132.8K` YT Subs (`67.0K` Non-IN) · `42` Email Inboxes · `137` Affiliates · **`$176,476` Rev** · `71.3%` GM · `$10,650` YT Promo / `$8,368` Retarget · **`+$65,836` EBITDA** · **`$244,965` End Cash** · `473` Tickets (`23.2` L3 hrs)

- **Product & Google AI:**
  - Integrate **Ironwood-2 / TPU v7e Video Distillation** + **NVIDIA Inception Open-Weight 4K Video Upscaler (NIM)** -> **Real-Time `360p` Draft Preview → Instant `4K` Master** (`-50%` cumulative video COGS vs Jan!).
  - Ship **Automated GCS Cold-Tier Lifecycle & Draft Purge Prompts** so Continuity Vault storage margins stay `>= 87%`.
- **YouTube Hub-and-Spoke & Content:**
  - **Launch Spoke 5 (`SceneFlow Europe / APAC`)** focused on highest-performing Q2 test market (`DE/FR` or `ZH/JA`).
  - Ramp Geo-Ringfenced YT Trailer budget to **`$10,650/mo`**; launch retargeting ads (`$8,368/mo`) specifically to custom Google Ads audiences of **`3M+` people who watched `>= 50%` of a SceneFlow YouTube episode**.
- **B2B Email & Affiliates:**
  - Scale email to **42 inboxes (`26.9K` emails/mo)**; launch **MENA English/Arabic outreach** targeting Dubai/Riyadh luxury real estate brokerages.
- **Ops & Hiring:** Begin recruiting **Senior Full-Stack / Vertex AI Engineer** (target start Sep 1) and **Growth / Paid Media Manager** (target start Q4).

### Month 9 — September 2027 *(60s Omni 2.0 GA, `500+` B2B Studios & Hire #2)*
> **Targets:** `1,113` Active Subs (`514` B2B / `578` B2C) · `163.7K` YT Subs (`91.3K` Non-IN) · `46` Email Inboxes · `167` Affiliates · **`$230,274` Rev** · `73.2%` GM · `$14,698` YT Promo / `$11,548` Retarget · **`+$93,205` EBITDA** · **`$339,850` End Cash** · `616` Tickets (`28.0` L3 hrs)

- **Product & Google AI:**
  - Ship **Gemini Omni 2.0 GA (`60s` continuous scenes + Semantic V2V Wardrobe/Lighting Patch)** — eliminates `44%` of clip regenerations!
  - Ship **1-Click YouTube Multi-Language Audio (MLA) Auto-Sync** for creator & agency channels.
  - Deliver **Hybrid `35%` Deflation Value Pass-Through**: keep credit pack prices fixed while cutting 1080p/4K per-second credit rates so users double production output (Jevons Paradox!).
- **YouTube Hub-and-Spoke & Content:**
  - Release **Q3 Flagship 60-Min `(Full Movie)` Feature** across all 6 channels with synchronized Hour-1 Premiere blasts; ramp trailer budget to **`$14,698/mo`**.
  - Begin filming **Diwali (Oct 29) & Holiday Family Legacy Showcase Mini-Films** to lead Q4 blitz.
- **B2B Email & Affiliates:**
  - Scale email to **46 inboxes (`29.4K` emails/mo)**; launch **"Q4 Holiday Memoir Rush" campaign** to US/UK photographers (*"Book 10 `$599` Christmas Family Legacy Films before Dec 10 — `$5,000+` extra Q4 profit"*).
  - Cross **`165+` active affiliates**; surpass **`500+` Active B2B2C Video Service Businesses (`514`)** — beating SceneFlow's original full-year studio milestone **3 months early!**
- **Ops, Finance & Hiring:**
  - **Hire #2 — Senior Full-Stack / Vertex AI Engineer (`$9,500/mo`):** Owns Vertex quota/Priority PayGo scaling, Cloud Run L4 mastering stability, and Gemini 4 Neon PR reviews.
  - **Hire #3 — Growth & Paid Media Manager (`$5,500/mo`):** Takes over daily Google Ads YouTube trailer optimization, retargeting ROAS, and regional creative testing.
  - Pay **Q3 IRS Estimated Quarterly Tax (Due Sep 15)** from the `28%` Tax Vault.

---

## 6. Stage 4 — Q4 2027: Double Holiday Super-Cycle & Year-2 Launchpad (Oct – Dec)

> **Stage 4 Objective:** Capitalize on the **Double Q4 Heritage Super-Cycle** (**Diwali Oct 29 + Indian Wedding Season** on the `60K+` Hub AND **Thanksgiving/Christmas Baby Boomer Memoirs** across NA/ES/PT/EU), ship Veo 4 Native 4K, scale past `1,000+` B2B Studios and `323K+` Global YT Subscribers, and prevent the Jan 2028 seasonal churn cliff.

### Month 10 — October 2027 *(1-Click Archive Ingest & Diwali Blitz)*
> **Targets:** `1,463` Active Subs (`656` B2B / `781` B2C) · `203.9K` YT Subs (`123.1K` Non-IN) · `51` Email Inboxes · `205` Affiliates · **`$300,722` Rev** *(`$300K/mo` milestone!)* · `74.4%` GM · `$20,283` YT Promo / `$15,936` Retarget · **`+$131,159` EBITDA** · **`$470,374` End Cash** · `806` Tickets (`33.9` L3 hrs)

- **Product & Google AI:**
  - Integrate **Gemini 4.5 Multimodal 2M-Context Ingest** -> ship **"1-Click Family Archive Builder"** (drop 25 smartphone album photos + 15-min Zoom interview -> complete chronological memoir Blueprint & Continuity Cast in 3 minutes!).
  - Load-test Cloud Run `nvidia-l4` & Vertex PayGo tiers for `3x` November–December holiday render concurrency.
- **YouTube Hub-and-Spoke & Content:**
  - **Diwali (Oct 29) & NRI Heritage Blitz** on `SceneFlow Originals` Hub (*"Gift Your Parents a 10-Minute Life Story Film This Diwali"* — converts NRI US/UK/UAE viewers & Indian wedding/export studios!).
  - Launch **Thanksgiving/Christmas Memoir Showcase Series** across `SceneFlow Cinema US`, `Español`, and `Brasil` (`$20,283/mo` geo-ringfenced trailers).
  - Cross **`200,000+` Total Network YouTube Subscribers (`123K+` Non-India)!**
- **B2B Email & Affiliates:**
  - Scale email to **51 inboxes (`32.6K` emails/mo)** with Holiday Capacity Urgency messaging; cross **`200+` active affiliates**.
  - Launch **Q4 Affiliate Leaderboard Bonus** (`+$2,500` prize for top 3 affiliates driving new Pro/Agency MRR in Oct–Dec).

### Month 11 — November 2027 *(Veo 4 Native 4K, Holiday Rush & Support/Partner Hires)*
> **Targets:** `1,919` Active Subs (`836` B2B / `1,050` B2C) · `254.0K` YT Subs (`162.9K` Non-IN) · `55` Email Inboxes · `254` Affiliates · **`$390,473` Rev** · `75.9%` GM · `$27,990` YT Promo / `$21,992` Retarget · **`+$171,496` EBITDA** · **`$639,984` End Cash** · `1,048` Tickets (`40.3` L3 hrs)

- **Product & Google AI:**
  - Ship **Veo 4 GA / Omni 2.5 Flash (AI-Co-Designed Sparse Video Diffusion)** -> **Native 4K Cinema at Jan 2027's 720p Cost** (`-63%` video COGS drop, pushing GAAP Gross Margin to **`75.9%`**!).
  - Ship **White-Label Holiday Rush Queue & SLA Dashboard** alerts so agencies hit Dec 19 Christmas delivery guarantees cleanly.
- **YouTube Hub-and-Spoke & Content:**
  - Drop **"Native 4K Veo 4 vs. Hollywood Camera" Side-by-Side Showcase** across all 6 channels — highest organic shareability event of the year!
  - Scale Geo-Ringfenced YT Trailer budget to **`$27,990/mo`** (bypassing Black Friday Meta CPM spikes!) and Retargeting to **`$21,992/mo`**; expand multilingual channel ops team (`$5,200/mo`) as network passes `250K` subs.
- **B2B Email & Affiliates:**
  - Scale email to **55 inboxes (`35.2K` emails/mo)**; launch **Black Friday / Cyber Monday Annual Prepaid Offer** (*"Lock `2 Months Free` + `5,000` Bonus Credits on Annual Pro/Agency"* — injects massive Q4 upfront cash & slashes Jan 2028 churn!).
- **Ops & Hiring:**
  - **Hire #4 — Regional Support Specialist #2 (`EMEA`/`APAC` timezone, `$3,800/mo`)** for true 24/7 holiday deadline coverage.
  - **Hire #5 — Affiliate & B2B Partnerships Manager (`$6,000/mo`):** Scales Tier 4 Senior Living, Real Estate Brokerage & AI Newsletter channel partnerships for FY 2028.

### Month 12 — December 2027 *(1,000+ B2B Studios, `323K` YT Subs & Anti-Cliff Pivot)*
> **Targets:** `2,502` Active Subs (`1,065` B2B / `1,398` B2C) · `323.5K` YT Subs (`218.6K` Non-IN) · `60` Email Inboxes · `314` Affiliates · **`$503,207` Rev** *(`$6.04M/yr` exit run-rate!)* · `77.0%` GM · `$38,626` YT Promo / `$30,349` Retarget · **`+$235,036` EBITDA** · **`$867,500` End Cash** · `1,349` Tickets (`46.7` L3 hrs)

- **Product & Google AI:**
  - Ship **Autonomous Agency Copilot & Predictive Localized `$29` Blueprint Pass Optimizer** (Gemini 4.5 Pro).
  - Trigger automated **Post-Holiday Retention Campaign** inside Studio Dashboard: (1) surface the **Evergreen Retiree 4-Episode Life-Series (`$1,495`)** & **Spring Real Estate Listing Playbooks** so memoir operators transition seamlessly into Q1 2028 revenue, and (2) highlight 1-click **`$19/mo` Pause-to-Vault** for seasonal operators so client Screening Room links stay live!
- **YouTube Hub-and-Spoke & Content:**
  - Premiere **"Best of SceneFlow 2027" Community Film Festival** across all 6 global channels (`323.5K` subs, `218.6K` Non-India) — driving massive zero-CAC January 2028 carryover!
- **B2B Email & Affiliates:**
  - Scale email to **60 inboxes (`38.4K` emails/mo)** pivoting mid-December to *"2028 New Year Revenue SKU"* outreach (Real Estate Spring Listings + Corporate Q1 Onboarding SOPs).
  - Surpass **`300+` active converting affiliates** and **`1,065` Active B2B2C VSP Studios**!
- **Ops, Finance & Hiring:**
  - **Hire #6 — 2nd Full-Stack / Video Pipeline Engineer (`$8,500/mo`)** preparing infrastructure for Year 2 (`5,000` studios).
  - Finalize FY 2027 CPA close, prepare **Q4 IRS Estimated Tax (Due Jan 15, 2028)** from Tax Vault, and lock FY 2028 Vertex Provisioned Throughput baseline sizing against `p70` steady traffic.

---

## 7. Master 12-Month KPI & Milestone Dashboard (Single-Page Tracker)

| Month | Active Subs (`B2B / B2C`) | Owned YT Subs (`Non-India`) | Email Inboxes | Active Aff. | Monthly Rev | GAAP COGS (`GM%`) | YT Promo / Retarget | GAAP EBITDA | End Cash (`$2K` / `$100K` GCP) | Tickets (`L3 Hrs`) |
| :--- | :---: | :---: | :---: | :---: | ---: | ---: | :---: | ---: | ---: | :---: |
| **Jan 2027** | `55` (`34/21`) | `61.6K` (`13.9K`) | `12` | `21` | `$11,495` | `$5,927` (`48.4%`) | `$450` / `$1,350` | `-$4,894` | `$11.7K` / `$14.2K` | `47` (`3.5h`) |
| **Feb 2027** | `120` (`71/48`) | `64.2K` (`15.7K`) | `16` | `31` | `$24,307` | `$11,171` (`54.0%`) | `$950` / `$2,850` | `-$406` | `$22.2K` / `$30.0K` | `88` (`6.1h`) |
| **Mar 2027** | `186` (`104/81`) | `67.2K` (`17.6K`) | `20` | `43` | `$37,904` | `$15,805` (`58.3%`) | `$950` / `$2,850` | `+$5,567` | `$31.9K` / `$47.1K` | `123` (`8.3h`) |
| **Apr 2027** | `263` (`140/120`) | `73.3K` (`21.9K`) | `24` | `56` | `$54,233` | `$20,840` (`61.6%`) | `$2,360` / `$2,884` | `+$12,808` | `$50.4K` / `$75.5K` | `162` (`10.4h`) |
| **May 2027** | `363` (`187/171`) | `81.4K` (`27.7K`) | `29` | `73` | `$75,645` | `$26,616` (`64.8%`) | `$3,257` / `$3,980` | `+$23,594` | `$80.6K` / `$118.3K` | `217` (`13.1h`) |
| **Jun 2027** | `494` (`247/239`) | `92.3K` (`35.6K`) | `33` | `91` | `$103,015` | `$33,560` (`67.4%`) | `$4,494` / `$5,493` | `+$33,711` | `$121.1K` / `$174.8K` | `289` (`16.3h`) |
| **Jul 2027** | `650` (`317/321`) | `109.5K` (`48.9K`) | `37` | `113` | `$135,032` | `$41,588` (`69.2%`) | `$7,718` / `$6,064` | `+$50,323` | `$175.8K` / `$247.7K` | `365` (`19.2h`) |
| **Aug 2027** | `850` (`403/430`) | `132.8K` (`67.0K`) | `42` | `137` | `$176,476` | `$50,680` (`71.3%`) | `$10,650` / `$8,368` | `+$65,836` | `$245.0K` / `$316.8K` | `473` (`23.2h`) |
| **Sep 2027** | `1,113` (`514/578`) | `163.7K` (`91.3K`) | `46` | `167` | `$230,274` | `$61,741` (`73.2%`) | `$14,698` / `$11,548` | `+$93,205` | `$339.9K` / `$411.7K` | `616` (`28.0h`) |
| **Oct 2027** | `1,463` (`656/781`) | `203.9K` (`123.1K`) | `51` | `205` | `$300,722` | `$77,096` (`74.4%`) | `$20,283` / `$15,936` | `+$131,159` | `$470.4K` / `$542.2K` | `806` (`33.9h`) |
| **Nov 2027** | `1,919` (`836/1,050`) | `254.0K` (`162.9K`) | `55` | `254` | `$390,473` | `$94,002` (`75.9%`) | `$27,990` / `$21,992` | `+$171,496` | `$640.0K` / `$711.8K` | `1,048` (`40.3h`) |
| **Dec 2027** | `2,502` (`1,065/1,398`) | `323.5K` (`218.6K`) | `60` | `314` | `$503,207` | `$115,898` (`77.0%`) | `$38,626` / `$30,349` | `+$235,036` | `$867.5K` / `$939.3K` | `1,349` (`46.7h`) |
| **FY27 Total** | **`2,502`** *(+`39` Pau)* | **`323.5K`** (`218.6K`) | **`60`** | **`314`** | **`$2,042,783`** | **`$554,924` (`72.8%`)** | **`$132.4K` / `$113.7K`** | **`$817,435`** | **`$867.5K` / `$939.3K`** | **`5,583`** (`249h`) |

---

## 8. Lean Hiring Schedule & Weekly Operating Cadence

### A. Trigger-Based Lean Team Hiring Map (Never Hire Ahead of Revenue!)

| Target Month | Trigger Metric | Role | Est. Monthly Cost | Primary KPI Owned |
| :---: | :--- | :--- | ---: | :--- |
| **Mar / Jun** | `>85` → `>150` B2B email pos. replies/mo | **Part-Time → Full-Time B2B SDR / Closer** | `$2,000 → $4,200` | Email reply-to-Pro conversion (`>= 11.5%`) & Agency demos |
| **Apr / Jul** | Launching `ES`/`PT` → `MENA`/`EU` Spokes | **PT → FT Multilingual Channel Producer & Shorts Editor** | `$1,500 → $3,500` | Regional CTR (`>= 5%`), Ep. 1 AVD (`>= 45%`), `3x/wk` Shorts |
| **Jun** | `>= 400` Active Subs or `> 45` L3 hrs/mo | **Bilingual (`EN`/`ES`) Customer & Agency Success (#1)** | `$3,800` | Agency onboarding, Pro churn `< 5.5%`, Whop chargebacks `< 0.5%` |
| **Sep** | `>= 750–950` Active Subs | **Senior Full-Stack / Vertex AI Engineer (#2)** | `$9,500` | Vertex `429 < 1%`, monthly Google AI model integrations, Neon PR merges |
| **Sep** | `>= 950` Active Subs / `>$25K/mo` paid | **Growth & Paid Media Manager (#3)** | `$5,500` | Regional YT Trailer CPS, Retargeting ROAS, CAPI tracking |
| **Nov** | `>= 1,400` Active Subs (`Q4 Rush`) | **Regional Support Specialist #2 (`EMEA`/`APAC`) + Partnerships Mgr** | `$3,800 + $6,000` | 24/7 holiday SLA, `300+` active affiliates, Senior Living/MLS deals |
| **Dec** | `>= 1,800+` Active Subs (`FY28 Prep`) | **2nd Video Pipeline / Frontend Engineer (#6)** | `$8,500` | Cloud Run L4 scale, Series Room / White-Label Agency v2 |

### B. Weekly & Monthly Founder Operating Rhythm
- **Daily (15 min):** Review `13:00 UTC` **Ops Monitor Daily Digest**, approve/merge Gemini 4 Neon P1/P2 bug PRs, and handle any escalated `$499/mo` Agency Scale or VIP partner inquiries.
- **Every Monday (60 min — Growth & Media Review):** Audit the 5 Circuit Breakers (Cash, YT Trailer CPS/AVD per region, Email domain health/reply rate, Vertex `429` rate, Affiliate fraud check) and approve that week's master episode + Shorts slate.
- **Every Friday (45 min — Product & Google AI Radar):** Review [`modelReleaseAnalyzer.ts`](../src/lib/models/modelReleaseAnalyzer.ts) catalog diffs, top 5 Gemini Neon ticket clusters (turn top friction point into a Monday PR!), and weekly Explorer -> Paid cohort conversion.
- **Day 1 of Every Month (90 min — Finance & Governor Reset):** Reconcile Whop + FastSpring payouts, sweep **`28%` (LLC) / `21%` (DE C-Corp) of net operating cash profit into the IRS Tax Vault**, update Deferred Revenue balance, and compute the exact **Paid Media Budget** for the new month!

---

## 9. Track B Deep-Dive: July 2027 `$2.5M` Institutional Seed Round & H2 Acceleration Schedule

Raising **after** proving product-market fit, gross margin expansion (`48.4% → 67.4%`), and cash profitability (`+$33.7K/mo` EBITDA at `$1.24M` run-rate) flips the power dynamic with VCs completely in your favor:

### A. Recommended Seed Deal Parameters & Strategic Use of Funds

| Seed Parameter | Recommended Target | Strategic Rationale |
| :--- | :--- | :--- |
| **Raise Timing & Amount** | **July 15, 2027 · `$2,500,000`** | Raised *after* hitting `$100K/mo` (`$1.24M` ARR) and profitability — eliminates survival discount |
| **Target Valuation & Dilution** | **`$16M` Post-Money (`~15.6%` dilution)** | Leaves Founder with **`~84.4%` equity** (`$52M–$66M` implied stake at Dec `$5.2M` Base ARR / `$10.6M` Run-Rate!) |
| **Non-Dilutive Co-Unlock** | **`+$350,000` Google AI-First Scale Credits** | Institutional Seed automatically qualifies `SceneFlow` for `$250K` Yr1 + `$100K` Yr2 GCP credits + Veo 4 EAP! |
| **H2 Capital Deployment (`Jul–Dec`)** | **`$660K` Paid Media** (`$356K` Global YT Promos + `$304K` Retarget/Sponsors) + **`~$750K` Accelerated Team Payroll** | **Net cash burn across all of H2 is ZERO:** SceneFlow returns to GAAP profit in **September (`+$23.7K`)**, hits **`+$304K/mo` EBITDA in December**, and ends FY27 with **`$3.68M` cash STILL in the bank**! |

### B. Track B (July `$2.5M` Seed) Monthly Dashboard (Jan – Dec 2027)

| Month | Active Subs (`B2B / Ent`) | Owned YT Subs (`Non-India`) | Email Inboxes | Monthly Rev | GM % | YT Promo / Retarget | Total OpEx | GAAP EBITDA | Ending Cash *(Incl. Seed & `$250K` GCP)* |
| :--- | :---: | :---: | :---: | ---: | ---: | :---: | ---: | ---: | ---: |
| **Jan–Jun (H1)** | `54 → 488` (`246` B2B) | `61.6K → 92.5K` (`35.7K`) | `12 → 33` | `$305,387` *(H1)* | `61.5%` | `$12.5K` / `$19.4K` | `$134,638` | `+$57,261` | **`$111,314`** *(Pre-Wire)* |
| **Jul 2027** *(Seed Close)* | `759` (`368 / 2`) | `136.1K` (`70.7K`) | `55` | `$162,843` | `67.0%` | `$22.7K` / `$19.3K` | `$173,645` | `-$64,488` | **`$2,600,478`** *(+$2.47M net wire)* |
| **Aug 2027** | `1,145` (`538 / 4`) | `204.0K` (`125.4K`) | `70` | `$247,759` | `69.9%` | `$36.7K` / `$31.3K` | `$203,800` | `-$30,683` | **`$2,677,262`** |
| **Sep 2027** *(Back in Black!)* | `1,656` (`759 / 7`) | `294.1K` (`198.1K`) | `82` | `$359,413` | `72.2%` | `$51.3K` / `$43.7K` | `$235,748` | **`+$23,719`** | **`$2,828,058`** |
| **Oct 2027** *(Diwali Blitz)* | `2,312` (`1,036 / 12`) | `404.5K` (`286.9K`) | `92` | `$502,133` | `73.6%` | `$67.5K` / `$57.5K` | `$307,723` | **`+$61,799`** | **`$3,045,571`** |
| **Nov 2027** *(Veo 4 4K)* | `3,118` (`1,371 / 17`) | `527.7K` (`385.7K`) | `100` | `$675,889` | `75.3%` | `$83.7K` / `$71.3K` | `$344,710` | **`+$164,392`** | **`$3,297,900`** |
| **Dec 2027** *(Series A Ready)* | **`4,092` (`1,773 / 24`)** | **`673.2K` (`502.4K`)** | **`108`** | **`$883,927`** | **`76.5%`** | `$94.5K` / `$80.5K` | `$371,596` | **`+$304,316`** | **`$3,677,297`** |
| **FY27 Track B Total** | **`4,092`** (`1,773` B2B) | **`673.2K`** (`502.4K`) | **`108`** | **`$3,137,351`** | **`72.5%`** | **`$368.9K` / `$323.0K`** | **`$1,771,860`** | **`+$516,316`** | **`$3,677,297`** *(`$777K` Cash EBITDA)* |


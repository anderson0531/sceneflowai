# SceneFlow Studio, LLC — NVIDIA Inception Companion Deck & L4 Verification Kit

> **How to Use This File:** [`docs/NVIDIA_INCEPTION_APPLICATION.md`](./NVIDIA_INCEPTION_APPLICATION.md) is the canonical application copy to paste into the NVIDIA Inception portal (`https://programs.nvidia.com/phoenix/application`). Use **this file** for:
> 1. **Pitch Deck Slides A & B** to insert into [`docs/SceneFlow_AI_Pitch_Deck_2027.pdf`](./SceneFlow_AI_Pitch_Deck_2027.pdf).
> 2. **Pre-Submission L4 GPU Verification** so your live GCP console and application benchmarks match 1:1.

---

## Part 1: Pitch Deck Slide Copy (Drop-In Slides for `SceneFlow_AI_Pitch_Deck_2027.pdf`)

### Slide A: Accelerated Computing & NVIDIA Architecture

**Headline:**
**Engineered for Longform 4K Cinema — Accelerated by NVIDIA GPUs**

**Subtitle:**
Short-form AI clip apps stall on CPU pipelines and per-clip API markups. SceneFlow pairs a persistent **Living Continuity Vault** with **NVIDIA GPU-accelerated 4K mastering and post-production microservices** on Google Cloud.

**4-Stage Pipeline Visual (Left → Right):**
1. **Continuity Vault & Blueprint**
   - Multi-age character, location, and heirloom prop token locking across 100–360+ shots.
2. **Multi-Modal Scene Generation**
   - Frame-anchored keyframes, motion synthesis, and 70+ language neural voice/score stems.
3. **NVIDIA NIM & TensorRT Post-Production *(Q1–Q2 2027 Roadmap)***
   - **TensorRT 4K VSR:** Deterministic 720p/1080p → 4K upscaling & temporal de-flickering.
   - **Audio2Face / Maxine NIM:** Multilingual lip-sync & archival interview audio restoration.
4. **NVIDIA L4 · NVENC 4K Mastering *(Cloud Run GPU Pipeline)***
   - GCP Cloud Run Jobs (`nvidia-l4`, `h264_nvenc` + automatic `libx264` CPU fallback) accelerating multi-track 4K master assembly (`[MEASURED_L4_SPEEDUP]` vs. CPU baseline).

**Bottom Callout Bar:**
`Hardware NVENC 4K Mastering (NVIDIA L4)` · `100–360+ Continuity-Locked Shots per Production` · `14 UI Locales · 70+ Dubbing Languages`

---

### Slide B: High-Intensity Longform Compute Flywheel

**Headline:**
**Every Studio Subscription Turns Longform Creative Demand Into Recurring GPU Compute**

**Left Column — Why Longform Drives Orders-of-Magnitude More Compute Than Clip Apps:**
- A casual short-form app renders one 5-second clip and churns.
- A single SceneFlow **15-to-68-minute feature or multi-episode series** executes **100–360+ continuity-locked shots**, **4K upscaling**, **multi-language dubbing**, and **4K NVENC mastering** across up to 70+ delivery languages.

**Right Column — Grounded 12-Month NVIDIA GPU Demand Curve:**
| Milestone | Active Workspaces (Target) | Monthly Longform / Express Cuts | Est. NVIDIA GPU Hours / Mo |
| :--- | :---: | :---: | :---: |
| **Q1 2027 (Launch Cohort)** | 50–150 Creators & Founding Operators | ~400 – 1,000 cuts | 750 – 2,000 L4 hrs |
| **Q3–Q4 2027 (FY27 Exit)** | 500 Studio Businesses + Self-Serve Creators | ~4,000 – 6,000 cuts + dubs | 8,000 – 15,000 L4/L40S hrs |

*(Ensure `SceneFlow_AI_Pitch_Deck_2027.pdf` also updates entity footer to `SceneFlow Studio, LLC`, pricing to `$9 / $29 PAYG / $49 / $149 / $599`, and Slide 5 phrasing to `"Autonomous Production Agent"`.)*

---

## Part 2: Pre-Submission Operational Checklist (Complete Before Submitting)

- [ ] **Deploy the NVIDIA L4 Cloud Run Job** in `us-central1` so your production GCP console reflects live L4 NVENC execution:
  ```bash
  export GCP_PROJECT_ID=sceneflowai-2d3e6
  ./scripts/deploy-ffmpeg-renderer.sh --gpu
  ```
- [ ] **Run one end-to-end 4K master render** on the NVIDIA L4 job and capture:
  1. The Cloud Run log line showing `encoder=h264_nvenc (NVIDIA L4 GPU)` (confirming it did **not** fall back to `libx264`).
  2. Actual wall-clock render time vs. CPU `libx264` to replace `[MEASURED_L4_SPEEDUP]` in `NVIDIA_INCEPTION_APPLICATION.md` and Slide A.
- [ ] **Verify `sceneflowai.studio`** shows only the factual `NVIDIA L4 · NVENC 4K Mastering` infrastructure item in `#trust-safety` (no premature partner/Inception badge).
- [ ] **Attach the regenerated pitch deck** (`docs/SceneFlow_AI_Pitch_Deck_2027.pdf`) with `SceneFlow Studio, LLC` footer and Slides A & B inserted, plus a direct link to `https://sceneflowai.studio` and `https://sceneflowai.studio/showcase`.

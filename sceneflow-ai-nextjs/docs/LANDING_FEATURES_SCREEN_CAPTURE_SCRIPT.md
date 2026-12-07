# SceneFlow Landing Page — Live App Screen Capture Script

This guide provides the complete shot-by-shot recording plan for all **8 Live Walkthrough Chapters** in the landing page **Key Features** section (`#key-features`), covering the entire **SceneFlow Studio** platform from Series Room through Producer & Team Studio, Clients & Agency Ops, and Studio Academy.

> **You record SILENT screen captures only (no microphone needed).**  
> Studio voiceover narration (`gemini-Algenib`) and sidechain-ducked background music are **already generated** for all 8 chapters in `public/landing/live-demos/audio/` and mastered automatically by `scripts/produce-live-feature-demos.ts`.

---

## Recording Checklist (8 Chapters · ~7 Minutes Total Raw Capture)

| # | Filename (`scripts/raw-feature-captures/`) | Studio Section | Mastered Audio | Start Route |
|---|---|---|---|---|
| 1 | `series-bible.mov` | Series Room | `45.9s` | `/dashboard/series` |
| 2 | `blueprint-lock.mov` | Blueprint Room | `44.4s` | `/dashboard/studio/[projectId]` |
| 3 | `continuity-library.mov` | Production Stage (Continuity) | `63.0s` | `/dashboard/workflow/vision/[projectId]` → Continuity Library |
| 4 | `beat-first-production.mov` | Production Stage (Beats & Keyframes) | `52.1s` | `/dashboard/workflow/vision/[projectId]` → Scene & Beats |
| 5 | `clips-flowdirector.mov` | Production Stage (Clips & FlowDirector) | `45.8s` | `/dashboard/workflow/vision/[projectId]` → Clips & FlowDirector |
| 6 | `mixer-screening.mov` | Screening Room & Streams | `51.3s` | `/dashboard/workflow/vision/[projectId]` → Mixer / Screening |
| 7 | `producer-ops.mov` | Producer Hub & Client Ops | `62.1s` | `/dashboard/producer` → `/dashboard/clients` |
| 8 | `studio-academy.mov` | Studio Academy & JIT Coach (`?`) | `55.6s` | Any Studio Room (`?` drawer) → `/dashboard/help` |
| 9 | `global-localization.mov` | Global Studio (14-Lang UI & 70+ Dubs) | `53.9s` | Top-bar Interface Language Switcher → Language Settings → Streams |

---

## Recording Setup (Do Once — 2 Minutes)

1. **App URL**: Open `https://sceneflowai.studio` in Chrome with a polished demo project & active multi-season Series loaded (and signed into an Operator Pro / Agency Scale / Admin account so **Producer & Team** appears in the Studio Sidebar).
2. **Window Size**: Resize Chrome to a clean **16:9** aspect ratio — **1920×1080** (or **2560×1440** at 100% browser zoom; the mastering script scales cleanly to razor-sharp `1920×1080` at `30 fps`).
3. **Clean Chrome Window**: Hide the bookmarks bar (`Cmd+Shift+B`), close unrelated tabs, and enable Do Not Disturb so no macOS notifications appear.
4. **Recorder**: macOS QuickTime (`Cmd+Shift+5` → *Record Selected Portion* or *Record Entire Screen*, Microphone: **None**), Screen Studio, or OBS.
5. **Pacing Tip**: Move the cursor smoothly and pause ~1.5 seconds on each highlighted UI panel so viewers can read real buttons, stoplights, and badges. Play `public/landing/live-demos/audio/<id>-mix.mp3` in headphones while clicking to match the exact voiceover pacing (the script also auto-fits ±25% duration smoothly).
6. **Where to drop raw files**: Save each recording into `scripts/raw-feature-captures/` using the exact filename above (`.mov`, `.mp4`, `.webm`, or `.mkv`).

---

## Chapter 1 — Series Room: One Series Bible. Every Episode Locked.
- **File**: `scripts/raw-feature-captures/series-bible.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/series-bible-mix.mp3` (**45.9s** — ready!)
- **Start Screen**: `/dashboard/series` (open an active multi-episode Series with Season switcher, portraits, locations, and props populated)

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:12` | Hold on Series Room overview showing the Season switcher (`Season 1` / `Season-Long Storyline` badge) and episode slate (`S1E01`–`S1E10`); scroll gently across episode cards. | *"Every multi-episode production in SceneFlow starts in the Series Room. Here is a live season slate with an overarching story bible, episode-by-episode arcs, and a shared Continuity Library."* |
| `0:12 – 0:25` | Open the **Series Bible / Continuity** tab; pause on locked Cast portraits, Voices, Locations, and Props. | *"Open the bible and you see the exact cast portraits, assigned voices, recurring locations, and signature props that stay locked across the entire season."* |
| `0:25 – 0:37` | Open **Series Audience Resonance** to reveal scores/notes, then briefly open **Series Director**. | *"Run Series Audience Resonance to inspect retention and pacing scores before a single script is written—or open the Series Director to refine the tone across all episodes at once."* |
| `0:37 – 0:46` | Click an episode card (showing *Continues From Previous Episode* & *Next Episode Handoff*) and hover/click **Start Project / Continue Project**. | *"When an episode is ready, one click launches it into the Blueprint Room with its synopsis, beats, and shared cast already wired in."* |

---

## Chapter 2 — Blueprint Room: Lock the Script Beats, Cast & Margin First.
- **File**: `scripts/raw-feature-captures/blueprint-lock.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/blueprint-lock-mix.mp3` (**44.4s** — ready!)
- **Start Screen**: `/dashboard/studio/[projectId]` (open a completed Blueprint)

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:13` | Start on the Film Treatment overview; scroll smoothly down the act-by-act beat cards. | *"Inside the Blueprint Room, SceneFlow turns a premise into a production-ready film treatment before you spend frame credits. Scroll the structured beat sheet—every act, turn, and duration is editable in plain language."* |
| `0:13 – 0:25` | Click through **Cast**, **Locations**, and **Props** cards and briefly show the **Global Art Style** selector/badge. | *"Switch to Cast, Locations, and Props to lock exact physical appearances, wardrobe baselines, and global art style."* |
| `0:25 – 0:36` | Open **Audience Resonance** scores & actionable recommendations, then click **Blueprint Director**. | *"On the right, Audience Resonance scores clarity, pacing, and emotional arc—surfacing actionable notes you choose whether to apply. Want a sharper midpoint or warmer tone? Open the Blueprint Director, review the exact diff..."* |
| `0:36 – 0:44` | Click **Go to Production Stage** (or transition into the Production Stage view). | *"...and when the story locks, send the entire package straight to the Production Stage."* |

---

## Chapter 3 — Continuity Library: Cast, Locations & Prop Variations (Flagship Proof!)
- **File**: `scripts/raw-feature-captures/continuity-library.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/continuity-library-mix.mp3` (**63.0s** — ready!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → open **Continuity Library** dialog

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:16` | Open **Continuity Library** on **Cast**; show green/amber/red stoplight badges; expand one character to show portrait, voice badge, and wardrobe. | *"Continuity is where AI film tools usually fall apart—so SceneFlow puts an entire visual continuity engine front and center. Open the Continuity Library and every asset is tracked with live stoplight readiness: green when ready, amber when changed, red when missing. In Cast, identity portraits, assigned voices, and scene wardrobes stay linked..."* |
| `0:16 – 0:30` | Hover/open **Unify character names** (or Cast toolbar + Library Agent readiness summary). | *"...and if a script ever introduces spelling drift like Marcus versus Marcus Thorne, one click unifies every scene and dialogue line automatically."* |
| `0:30 – 0:44` | Click **Locations** tab; show stoplight camera icons and expand a location with **Set Versions** (`Base → Step 1`). | *"Switch to Locations to inspect connected set versions—from an intact room to a damaged aftermath—anchored step by step from the base still."* |
| `0:44 – 1:03` | Click **Props** tab; show `Hide/Show list`, stoplight cameras, expand a prop showing `Scene N` badges, dimensions, and **Prop Variations** (`+ Add variation` / Step 1 card). | *"Now open Props: collapsible scene-tagged cards track dimensions, stoplights, and chronological prop variations—like a compass intact in Scene One and cracked from Scene Three onward—so every downstream still and video clip stays physically consistent."* |

---

## Chapter 4 — Production Stage: Direct Every Beat. Lock Every Keyframe.
- **File**: `scripts/raw-feature-captures/beat-first-production.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/beat-first-production-mix.mp3` (**52.1s** — ready!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → Scene Script & Beat Storyboard

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:14` | Show an expanded Scene with screenplay lines on one side and beat cards on the other; scroll across 2–3 beats. | *"On the Production Stage, your script is organized scene by scene and beat by beat. Open any scene to inspect the screenplay alongside its beat breakdown—every shot carries camera framing, blocking, lighting, and dialogue timing."* |
| `0:14 – 0:29` | Click **Direct Shot** on a beat; highlight the auto-bound cast, wardrobe, location version, and prop variation chips. | *"Click Direct Shot and you see exactly which continuity references are bound to that frame: the characters in shot, their active wardrobe, the active location state, and the exact prop variation for that moment in the story."* |
| `0:29 – 0:41` | Show a crisp generated **Start / End Keyframe** pair (toggle Start/End or open preview). | *"Edit any framing note or click to generate a high-resolution start and end keyframe anchored to those locked assets."* |
| `0:41 – 0:52` | Click **Play** on the Scene **Animatic** preview and let it play for 8–10 seconds. | *"Once keyframes land, press play on the Animatic to preview your cut with synchronized dialogue, SFX, and score before rendering video."* |

---

## Chapter 5 — Production Stage: Multi-Take Video Clips & FlowDirector Review.
- **File**: `scripts/raw-feature-captures/clips-flowdirector.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/clips-flowdirector-mix.mp3` (**45.8s** — ready!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → Scene with rendered video clips

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:14` | Click **Play** on a rendered beat video clip directly inside the beat workbench; let it play ~10 seconds. | *"When your keyframes look right, SceneFlow turns them into reference-locked motion clips right inside the same beat timeline. Watch the rendered clip play back directly in the card—keeping the exact character likeness, wardrobe, and set architecture from your keyframes."* |
| `0:14 – 0:25` | Click between **Take 1 / Take 2** pills (or show the clip multi-take controls). | *"Need an alternate performance or camera move? Generate an additional take and switch between takes without losing your previous render."* |
| `0:25 – 0:36` | Open the **Production Agent** modal (or show the **Agent Run Dock** progress view). | *"For full scenes, the Production Agent coordinates audio, stills, and video automatically with adaptive rate-limit pacing so large batches finish cleanly."* |
| `0:36 – 0:46` | Open **FlowDirector / Scene Review** showing continuity and pacing diagnostics. | *"Before moving to final mix, FlowDirector reviews the cut for visual continuity and pacing anomalies—giving you studio-grade quality control on every scene."* |

---

## Chapter 6 — Screening Room: Broadcast Mix, 70+ Languages & Zero-Login Screening.
- **File**: `scripts/raw-feature-captures/mixer-screening.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/mixer-screening-mix.mp3` (**51.3s** — ready!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → Audio Mixer / Language Streams → Screening Room

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:14` | Open the **Audio Mixer / Timeline** showing Dialogue, Narration, SFX, and Music tracks; briefly scrub or adjust a slider. | *"Finally, SceneFlow finishes your film from mix to premiere in one workspace. Open the Broadcast Mixer to balance dialogue, narration, sound effects, and underscore on separate tracks with instant playback."* |
| `0:14 – 0:28` | Open **Language Streams** showing multilingual dubbing options / active languages. | *"Need global reach? Generate dubbed language streams—translating dialogue, voice performances, and subtitles across more than seventy languages while preserving your scene timing."* |
| `0:28 – 0:40` | Open the **Screening Room** player (or shareable `/s/` screening link) and play the finished cut for ~10 seconds, switching language if available. | *"When your cut is locked, publish straight to the Screening Room. Clients, executives, or collaborators open a clean, zero-login screening link on any device, switch audio languages on the fly..."* |
| `0:40 – 0:51` | Open the **Review / Notes** drawer or **Export / Publish** controls. | *"...and leave frame-accurate review notes—or export your final master ready for YouTube, festivals, and broadcast."* |

---

## Chapter 7 — Producer Hub & Client Ops: White-Label Agency OS & Team Seats.
- **File**: `scripts/raw-feature-captures/producer-ops.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/producer-ops-mix.mp3` (**62.1s** — ready!)
- **Start Screen**: `/dashboard/producer` (click **Producer & Team** in the Studio Sidebar)

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:15` | Hold on `/dashboard/producer` showing the **Studio Telemetry Strip** (`Studio Brand`, `Team Seats`, `Commercial Addendum`, `Quarantine Queue`) and click **Brand & Legal** briefly to show the **Live Client Portal Header Preview** + Commercial Addendum badge. | *"For agencies and video service providers, SceneFlow includes a complete operational command center right inside the Studio Sidebar. Open Producer and Team to configure your white-label brand identity, preview your client portal header, and lock your Commercial Producer Addendum."* |
| `0:15 – 0:32` | Click the **Team & Seats** tab; hover the active Team Roster, Invite & Delegate console (Role selector, Monthly Credit Cap, Project & Series delegation pills), and scroll briefly to **Locale Auto-Routing**. | *"In Team and Seats, invite Workspace Admins, Project Managers with hard monthly credit caps, and zero-credit QA Reviewers—delegating individual projects or entire multi-episode series and auto-routing client intakes across fourteen languages."* |
| `0:32 – 0:46` | Click **Continuity & Quarantine** tab showing the EXIF-stripped Quarantine Staging Review cards and **Promote to Continuity** button (optional 2s glance at **Client Intake** tab). | *"Switch to Continuity and Quarantine to review EXIF-stripped client photo uploads and promote verified references in one click."* |
| `0:46 – 1:02` | Click **Clients & Agency Ops** in the header (`/dashboard/clients`) and click smoothly across **Client CRM**, **Blueprint Funnel**, **PM Scorecard**, and **Storage Hygiene**. | *"Then jump into Clients and Agency Ops to monitor your Client CRM, Kanban SLA alerts, Blueprint conversion funnel, PM margin scorecard, and one-click vault draft cleanup."* |

---

## Chapter 8 — Studio Academy & Press-? JIT Coach: Zero-Learning-Curve Onboarding.
- **File**: `scripts/raw-feature-captures/studio-academy.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/studio-academy-mix.mp3` (**55.6s** — ready!)
- **Start Screen**: Any Studio Room (e.g., Production Stage or Blueprint Room), then `/dashboard/help`

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:16` | Start inside **Production Stage** or **Blueprint Room**; press `?` (or click the `?` Help icon in the top-right header) to slide open the live **Just-In-Time (JIT) Coach** drawer showing the contextual **Screen Map**. | *"Great production software should never leave you staring at a blank timeline or burning credits by trial and error. That is why SceneFlow builds Studio Academy and the Just-In-Time Coach directly into every workspace. From any screen—Series Room, Blueprint Room, Production Stage, or Producer Hub—press the question mark key to open a context-aware Screen Map."* |
| `0:16 – 0:31` | Scroll smoothly down the **60-Second Checklist** inside the JIT drawer and hover a **1-click studio action** button so viewers see the live room shortcut. | *"In seconds, you see what every control does, follow a sixty-second workflow checklist, and trigger one-click studio actions without leaving your project."* |
| `0:31 – 0:44` | Close the drawer and click **Studio Academy** in the Studio Sidebar (`/dashboard/help`); scroll across the structured course catalog. | *"When you want a deeper walkthrough or need to onboard a new Project Manager, open Studio Academy in the sidebar for step-by-step interactive courses..."* |
| `0:44 – 0:56` | Open one course module / lesson card (e.g., Continuity Library or Producer Hub playbook) showing step-by-step interactive guidance. | *"...from first concept to published multi-language master."* |

---

## Chapter 9 — Global Studio: 14-Language Native Studio UI & 70+ Language Audio Dubs.
- **File**: `scripts/raw-feature-captures/global-localization.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/global-localization-mix.mp3` (**53.9s** — ready!)
- **Start Screen**: Studio Header (`aria-label="Interface language"`) → `/dashboard/settings` → Production Stage **Streams**

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:13` | Open the top-bar **Interface Language** picker inside SceneFlow Studio showing all 14 native languages organized by region. | *"Filmmaking and client studios operate across borders—so SceneFlow is natively localized from top to bottom. Click the language selector in the studio header and the entire workspace translates instantaneously across fourteen native languages..."* |
| `0:13 – 0:28` | Switch live across **Español**, **日本語**, and **العربية** (showing full right-to-left RTL layout mirroring!), then return to **English**. | *"...including Spanish, Japanese, Thai, Hindi, French, German, and full right-to-left Arabic—complete with localized navigation, tooltips, and production controls."* |
| `0:28 – 0:40` | Open **Language Settings** (`/dashboard/settings`) showing independent **Interface Language** vs. **Story Language** controls. | *"Best of all, your interface language stays completely independent from your story language. A Tokyo or Madrid producer can direct in their native studio UI..."* |
| `0:40 – 0:54` | Open Production Stage **Streams** tab showing **Multiple Synchronized Audio Dubs** across languages ready for Screening Room playback. | *"...while generating scripts, character voiceovers, and synchronized audio dubs across more than seventy languages—then let global clients switch dubbed tracks live inside the Screening Room."* |

---

## Automated Screen Capture (Option A) & Audio/Video Mastering Commands

Run from `sceneflow-ai-nextjs/`:

```bash
# Option A: Automated Chrome screen capture against live production (sign in once interactively)
npx tsx scripts/capture-live-feature-demos.ts --project 00000000-0000-4000-8000-000000000003

# Inspect project scenes, motion clips & audio dubs only (no recording):
npx tsx scripts/capture-live-feature-demos.ts --project 00000000-0000-4000-8000-000000000003 --inspect-only

# Record a single chapter and re-master immediately:
npx tsx scripts/capture-live-feature-demos.ts --project 00000000-0000-4000-8000-000000000003 --chapters global-localization
```

Or manual mastering commands:

```bash
# 1. Generate (or refresh) automated studio voiceover + ducked background score MP3s
npx tsx scripts/produce-live-feature-demos.ts --audio-only

# 2. Check which raw captures are detected in scripts/raw-feature-captures/
npx tsx scripts/produce-live-feature-demos.ts --dry-run

# 3. Master all dropped raw captures into 1080p MP4 + WebM + WebP posters + manifest
npx tsx scripts/produce-live-feature-demos.ts --all

# Or master a single chapter right after recording it:
npx tsx scripts/produce-live-feature-demos.ts --id producer-ops --force-video

# Optional: supply your own custom score track and music volume (default 0.14 = -17 dB)
npx tsx scripts/produce-live-feature-demos.ts --all --music ./path/to/score.mp3 --music-vol 0.16
```

Once mastered, `src/config/landing/liveFeatureDemosManifest.ts` updates automatically and the landing page switches each completed chapter to real `<video>` playback with the **"Real App Capture · Unedited UI"** badge.

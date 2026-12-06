# SceneFlow Landing Page — Live App Screen Capture Script

This guide provides the exact shot-by-shot recording plan for the **6 Live Walkthrough Chapters** in the landing page **Key Features** section (`#key-features`).

> **You record SILENT screen captures only (no microphone needed).**  
> Voiceover narration (`gemini-Algenib`) and sidechain-ducked background music are generated and mastered automatically by `scripts/produce-live-feature-demos.ts`.

---

## Recording Setup (Do Once — 2 Minutes)

1. **App URL**: Open `https://sceneflowai.studio` in Chrome with a polished demo project & active Series already loaded.
2. **Window Size**: Resize Chrome to a clean **16:9** aspect ratio — **1920×1080** (or **2560×1440** at 100% browser zoom; the mastering script scales cleanly to razor-sharp `1920×1080` at `30 fps`).
3. **Clean Chrome Chrome**: Hide bookmarks bar (`Cmd+Shift+B`), close unrelated tabs, enable Do Not Disturb so no macOS notifications pop up.
4. **Recorder**: macOS QuickTime (`Cmd+Shift+5` → *Record Selected Portion* or *Record Entire Screen*, Microphone: **None**), Screen Studio, or OBS.
5. **Pacing Tip**: Move the cursor smoothly and pause ~1.5 seconds on each highlighted UI panel so viewers can read real buttons, stoplights, and badges. You can play `public/landing/live-demos/audio/<id>-mix.mp3` in headphones while clicking to match the exact voiceover pacing (the script also auto-fits ±25% duration smoothly).
6. **Where to drop raw files**: Save each recording into `scripts/raw-feature-captures/` using the exact filename below (`.mov`, `.mp4`, `.webm`, or `.mkv`).

---

## Chapter 1 — Series Room: One Series Bible. Every Episode Locked.
- **File**: `scripts/raw-feature-captures/series-bible.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/series-bible-mix.mp3` (**50.4s** — already generated!)
- **Start Screen**: `/dashboard/series` (open an active multi-episode Series with portraits/locations/props populated)

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:13` | Hold on Series Room overview showing season title & episode slate; scroll gently across episode cards. | *"Every multi-episode production in SceneFlow starts in the Series Room. Here is a live season slate with an overarching story bible, episode-by-episode arcs, and a shared Continuity Library."* |
| `0:13 – 0:27` | Open the **Series Bible / Continuity** view; pause on locked Cast portraits, Voices, Locations, and Props. | *"Open the bible and you see the exact cast portraits, assigned voices, recurring locations, and signature props that stay locked across the entire season."* |
| `0:27 – 0:40` | Open **Series Audience Resonance** to reveal scores/notes, then briefly show **Series Director**. | *"Run Series Audience Resonance to inspect retention and pacing scores before a single script is written—or open the Series Director to refine the tone across all episodes at once."* |
| `0:40 – 0:50` | Click an episode card and hover/click **Start Episode / Open in Blueprint**. | *"When an episode is ready, one click launches it into the Blueprint Room with its synopsis, beats, and shared cast already wired in."* |

---

## Chapter 2 — Blueprint Room: Lock the Script Beats, Cast & Margin First.
- **File**: `scripts/raw-feature-captures/blueprint-lock.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/blueprint-lock-mix.mp3` (**48.8s** — already generated!)
- **Start Screen**: `/dashboard/studio/[projectId]` (open a completed Blueprint)

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:14` | Start on the Film Treatment overview; scroll smoothly down the act-by-act beat cards. | *"Inside the Blueprint Room, SceneFlow turns a premise into a production-ready film treatment before you spend frame credits. Scroll the structured beat sheet—every act, turn, and duration is editable in plain language."* |
| `0:14 – 0:27` | Click through **Cast**, **Locations**, and **Props** cards and briefly show the **Global Art Style** selector/badge. | *"Switch to Cast, Locations, and Props to lock exact physical appearances, wardrobe baselines, and global art style."* |
| `0:27 – 0:39` | Open **Audience Resonance** scores & actionable recommendations, then click **Blueprint Director**. | *"On the right, Audience Resonance scores clarity, pacing, and emotional arc—surfacing actionable notes you choose whether to apply. Want a sharper midpoint or warmer tone? Open the Blueprint Director, review the exact diff..."* |
| `0:39 – 0:49` | Click **Go to Production Stage** (or transition into the Production view). | *"...and when the story locks, send the entire package straight to the Production Stage."* |

---

## Chapter 3 — Continuity Library: Cast, Locations & Prop Variations (Flagship Proof!)
- **File**: `scripts/raw-feature-captures/continuity-library.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/continuity-library-mix.mp3` (**67.5s** — already generated!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → open **Continuity Library** dialog

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:17` | Open **Continuity Library** on **Cast**; show green/amber/red stoplight badges; expand one character to show portrait, voice badge, and wardrobe. | *"Continuity is where AI film tools usually fall apart—so SceneFlow puts an entire visual continuity engine front and center. Open the Continuity Library and every asset is tracked with live stoplight readiness: green when ready, amber when changed, red when missing. In Cast, identity portraits, assigned voices, and scene wardrobes stay linked..."* |
| `0:17 – 0:32` | Hover/open **Unify character names** (or Cast toolbar + Library Agent readiness summary). | *"...and if a script ever introduces spelling drift like Marcus versus Marcus Thorne, one click unifies every scene and dialogue line automatically."* |
| `0:32 – 0:47` | Click **Locations** tab; show stoplight `<Camera>` icons and expand a location with **Set Versions** (`Base → Step 1`). | *"Switch to Locations to inspect connected set versions—from an intact room to a damaged aftermath—anchored step by step from the base still."* |
| `0:47 – 1:08` | Click **Props** tab; show `Hide/Show list`, stoplight cameras, expand a prop showing `Scene N` badges, dimensions, and **Prop Variations** (`+ Add variation` / Step 1 card). | *"Now open Props: collapsible scene-tagged cards track dimensions, stoplights, and chronological prop variations—like a compass intact in Scene One and cracked from Scene Three onward—so every downstream still and video clip stays physically consistent."* |

---

## Chapter 4 — Production Stage: Direct Every Beat. Lock Every Keyframe.
- **File**: `scripts/raw-feature-captures/beat-first-production.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/beat-first-production-mix.mp3` (**56.6s** — already generated!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → Scene Script & Beat Storyboard

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:15` | Show an expanded Scene with screenplay lines on one side and beat cards on the other; scroll across 2–3 beats. | *"On the Production Stage, your script is organized scene by scene and beat by beat. Open any scene to inspect the screenplay alongside its beat breakdown—every shot carries camera framing, blocking, lighting, and dialogue timing."* |
| `0:15 – 0:32` | Click **Direct Shot** on a beat; highlight the auto-bound cast, wardrobe, location version, and prop variation chips. | *"Click Direct Shot and you see exactly which continuity references are bound to that frame: the characters in shot, their active wardrobe, the active location state, and the exact prop variation for that moment in the story."* |
| `0:32 – 0:45` | Show a crisp generated **Start / End Keyframe** pair (toggle Start/End or open preview). | *"Edit any framing note or click to generate a high-resolution start and end keyframe anchored to those locked assets."* |
| `0:45 – 0:57` | Click **Play** on the Scene **Animatic** preview and let it play for 8–10 seconds. | *"Once keyframes land, press play on the Animatic to preview your cut with synchronized dialogue, SFX, and score before rendering video."* |

---

## Chapter 5 — Production Stage: Multi-Take Video Clips & FlowDirector Review.
- **File**: `scripts/raw-feature-captures/clips-flowdirector.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/clips-flowdirector-mix.mp3` (**50.3s** — already generated!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → Scene with rendered video clips

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:15` | Click **Play** on a rendered beat video clip directly inside the beat workbench; let it play 10 seconds. | *"When your keyframes look right, SceneFlow turns them into reference-locked motion clips right inside the same beat timeline. Watch the rendered clip play back directly in the card—keeping the exact character likeness, wardrobe, and set architecture from your keyframes."* |
| `0:15 – 0:27` | Click between **Take 1 / Take 2** pills (or show the clip multi-take controls). | *"Need an alternate performance or camera move? Generate an additional take and switch between takes without losing your previous render."* |
| `0:27 – 0:39` | Open the **Production Agent** modal (or show the **Agent Run Dock** progress view). | *"For full scenes, the Production Agent coordinates audio, stills, and video automatically with adaptive rate-limit pacing so large batches finish cleanly."* |
| `0:39 – 0:50` | Open **FlowDirector / Scene Review** showing continuity and pacing diagnostics. | *"Before moving to final mix, FlowDirector reviews the cut for visual continuity and pacing anomalies—giving you studio-grade quality control on every scene."* |

---

## Chapter 6 — Screening Room: Broadcast Mix, 70+ Languages & Zero-Login Screening.
- **File**: `scripts/raw-feature-captures/mixer-screening.mov`
- **Mastered Audio Mix**: `public/landing/live-demos/audio/mixer-screening-mix.mp3` (**55.7s** — already generated!)
- **Start Screen**: `/dashboard/workflow/vision/[projectId]` → Audio Mixer / Language Streams → Screening Room

| Time | On-Screen Click / Action | Automated Voiceover Line |
|---|---|---|
| `0:00 – 0:15` | Open the **Audio Mixer / Timeline** showing Dialogue, Narration, SFX, and Music tracks; briefly scrub or adjust a slider. | *"Finally, SceneFlow finishes your film from mix to premiere in one workspace. Open the Broadcast Mixer to balance dialogue, narration, sound effects, and underscore on separate tracks with instant playback."* |
| `0:15 – 0:31` | Open **Language Streams** showing multilingual dubbing options / active languages. | *"Need global reach? Generate dubbed language streams—translating dialogue, voice performances, and subtitles across more than seventy languages while preserving your scene timing."* |
| `0:31 – 0:44` | Open the **Screening Room** player (or shareable `/s/` screening link) and play the finished cut for 10 seconds, switching language if available. | *"When your cut is locked, publish straight to the Screening Room. Clients, executives, or collaborators open a clean, zero-login screening link on any device, switch audio languages on the fly..."* |
| `0:44 – 0:56` | Open the **Review / Notes** drawer or **Export / Publish** controls. | *"...and leave frame-accurate review notes—or export your final master ready for YouTube, festivals, and broadcast."* |

---

## Automated Audio, Music & Video Mastering Commands

Run from `sceneflow-ai-nextjs/`:

```bash
# 1. Generate (or refresh) automated studio voiceover + ducked background score MP3s
npx tsx scripts/produce-live-feature-demos.ts --audio-only

# 2. Check which raw captures are detected in scripts/raw-feature-captures/
npx tsx scripts/produce-live-feature-demos.ts --dry-run

# 3. Master all dropped raw captures into 1080p MP4 + WebM + WebP posters + manifest
npx tsx scripts/produce-live-feature-demos.ts --all

# Or master a single chapter right after recording it:
npx tsx scripts/produce-live-feature-demos.ts --id continuity-library --force-video

# Optional: supply your own custom score track and music volume (default 0.14 = -17 dB)
npx tsx scripts/produce-live-feature-demos.ts --all --music ./path/to/score.mp3 --music-vol 0.16
```

Once mastered, `src/config/landing/liveFeatureDemosManifest.ts` updates automatically and the landing page switches each completed chapter to real `<video>` playback with the **"Real App Capture · Unedited UI"** badge.

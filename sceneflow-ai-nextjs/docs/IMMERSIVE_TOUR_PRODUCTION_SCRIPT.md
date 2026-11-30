# SceneFlow Immersive Tour™ — 9-Space Deep Content Production Script (30s–60s / Space)

**Property:** 742 Oceanfront Terrace, Malibu, CA 90265 — Modern Coastal Architectural Estate (5 Beds · 6.5 Baths · 6,240 Sq Ft / 580 m² · 0.68 Acres)
**On-Camera Advisor:** Elena Vance — Senior Property Advisor · Pacific Crest Luxury Estates
**Reference Portrait:** `public/images/property-tours/demo/agent-elena-presenter.jpg`
**Target Duration per Space:** **30s to 60s** (**5 to 8 clips** × 6s–8s each panning the room and detailing architectural features)
**Languages:** English (`en`) · Español (`es`) · 日本語 (`ja`) · ภาษาไทย (`th`)

---

## Quick-Start Playbook: Input → Action → Output (All 5 Asset Types)

Every space in SceneFlow Immersive Tour™ uses up to **5 asset types**. You can create any of them manually (in Flow / Veo / Imagen / ElevenLabs) **OR** automatically via CLI (`npm run tour:content`).

| # | Asset Type (What It Powers in Player) | Input (What You Feed In) | Action (Manual Tool OR 1-Line CLI) | Output (Exact File Path & Folder) |
|---|---|---|---|---|
| **1** | **Still Keyframe Plates** *(4 views per room for `← / →` 360° exploration & video Start Frames)* | **View 1 (`0°`):** Text prompt only.<br>**Views 2–4 (`+90° R`, `180°`, `-90° L`):** `plate-{space}-n.jpg` as **Ref Image 1** + camera-relative rotation prompt. | **Manual:** Imagen 3 / Gemini Image / Flux Kontext (`16:9`, 2K JPG).<br>**CLI:** `npm run tour:content -- --mode=plates --spaces=office --upload-blob` | `public/media/property-tours/demo/plates/plate-{space}-{n\|e\|s\|w}.jpg` |
| **2** | **Room-Panning Video Clips** *(6 × 8s = 48s muted clips sequenced during Space Overview & Auto-Tour)* | Matching still plate (`plate-{space}-{n\|e\|s\|w}.jpg`) as **Start Frame** + camera motion prompt. *(Optional: adjacent plate as End Frame.)* | **Manual:** Google Flow / Veo 3 / Kling (`16:9`, 8s, **mute/remove audio**).<br>**CLI:** `npm run tour:content -- --mode=overview-clips --spaces=office --clips-per-space=6 --clip-duration=8 --upload-blob` | `public/media/property-tours/demo/clip-{space}-overview-01-n.mp4` … `06-e.mp4` |
| **3** | **Space Overview Narration Audio** *(~46s voiceover that narrates the room & drives auto-pan timing)* | Verbatim room overview text script (in `EN`, `ES`, `JA`, `TH` below). | **Manual:** ElevenLabs (`eleven_v3` for TH; studio advisor voice for EN/ES/JA) → export 44.1 kHz 128 kbps MP3.<br>**CLI:** `npm run tour:content -- --mode=audio --spaces=office --langs=en,es,ja,th --upload-blob` | `public/media/property-tours/demo/narration-{space}-{en\|es\|ja\|th}.mp3` |
| **4** | **In-Scene Agent Sync Video** *(On-camera presenter Elena Vance speaking inside the room)* | **Ref Image 1:** `public/images/property-tours/demo/agent-elena-presenter.jpg`<br>**Ref Image 2:** `plate-{space}-n.jpg`<br>**Script:** 4 × 8s dialogue lines (`~32s`). | **Manual (EN):** Generate 4 × 8s Veo clips (`-part1.mp4`…`-part4.mp4`) with Elena speaking, then `npm run tour:publish-local` auto-stitches them.<br>**Auto Lip-Sync (ES/JA/TH):** Use the stitched EN video as base + run `npm run tour:content -- --mode=agent-sync --spaces=office --langs=es,ja,th --upload-blob` | Drop parts as:<br>`public/media/property-tours/demo/agent-sync-{space}-{lang}-part1.mp4` … `-part4.mp4`<br>*(Stitches to `agent-sync-{space}-{lang}.mp4`)* |
| **5** | **Feature Deep-Dive Highlights** *(Audio-only 15s–20s chapters when buyer clicks a Feature Deep-Dive pill under the stage — no separate video required!)* | Verbatim highlight text script (EN / ES / JA / TH — printed in Section 1E & stored in `demoDeepContent.ts`). | **Fastest (Recommended CLI):** Run 1 command to auto-generate all 12 MP3s & upload to CDN:<br>`npm run tour:content -- --mode=audio --spaces=office --langs=en,es,ja,th --include-highlights --upload-blob`<br>**Manual:** Paste each script into ElevenLabs / Gemini TTS → save MP3. | `public/media/property-tours/demo/highlight-{highlightId}-{en\|es\|ja\|th}.mp3`<br>*(Note: even if omitted, `/api/property-tours/demo-audio` auto-synthesizes on first click; pre-rendering gives instant 0ms CDN playback.)* |

### Final Publish Step (Whenever You Generate Files Manually)
After dropping any `.jpg`, `.mp4`, or `.mp3` files into `public/media/property-tours/demo/` (or `demo/plates/`):
```bash
npm run tour:publish-local -- --dry-run   # 1. Verify detected files & -partN stitch groups
npm run tour:publish-local                # 2. Stitch -partN MP4s, upload all to Vercel Blob CDN, update demoMediaUrls.ts
```
Then commit & push `src/lib/propertyTours/demoMediaUrls.ts` to `main` so production (`https://sceneflowai.studio`) serves them immediately from Vercel Blob CDN!

---

## 0. Production Specs, 360° Continuity Bible & Drop-In Filenames

### How 360° Room Continuity Works (Existing Property vs. Pre-Construction Visualization)
Each room contains **4 linked viewpoints** giving buyers a seamless **360° room perspective** navigated in the player via intuitive **`←` Look Left / `→` Look Right** controls (`360° · 1/4` → `4/4`). *(Internal filenames keep `-n`, `-e`, `-s`, `-w` for deterministic auto-wiring, representing `0°`, `+90° Right`, `180° Opposite`, and `-90° Left`.)*

- **Workflow A — Existing Property (4 Agent-Captured Photos):**
  In a live listing, the agent stands at the center of the room and uploads **4 continuity photos** (`0°`, `+90° Right`, `180° Opposite`, `-90° Left`). When generating AI staging or remodeling, pass **View 1 (`0° Base Anchor`) as Reference Image 1** (material/lighting lock) and the **original photo of that wall as Reference Image 2** (exact structural geometry lock).
- **Workflow B — Under Construction / AI Visualization (1 Base Anchor + Camera-Relative 90° Rotation):**
  **Never prompt image models with abstract compass labels (`North / East / South / West`)** — image models have no compass sensor and will invent disconnected rooms with mismatched floors, ceilings, and lighting. Instead:
  1. Generate **View 1 (`0° Base Anchor` — `plate-{space}-n.jpg`)** first with zero reference images to establish the master architecture, flooring planks, ceiling beams, window mullions, and daylight direction.
  2. Attach **`plate-{space}-n.jpg` as Reference Image 1** for Views 2, 3, and 4 and instruct the model with **camera-relative rotation from the exact same standing spot (eye level 1.5m)**:
     - **View 2 (`+90° Right` — `plate-{space}-e.jpg`):** Attach `plate-{space}-n.jpg` *(Ref 1)*. Instruct: *"Stand in the exact same center spot and rotate the camera **90 degrees to the right** from Reference Image 1; the right edge of Reference Image 1 continues seamlessly onto the left edge of this frame; primary window daylight enters from the left."*
     - **View 3 (`180° Opposite` — `plate-{space}-s.jpg`):** Attach `plate-{space}-n.jpg` *(Ref 1)* + optionally `plate-{space}-e.jpg` *(Ref 2)*. Instruct: *"Rotate the camera **180 degrees directly opposite** Reference Image 1 (90° to the right of View 2); the primary window from Reference Image 1 is now directly behind the camera, casting even frontal daylight onto the wall ahead."*
     - **View 4 (`-90° Left` — `plate-{space}-w.jpg`):** Attach `plate-{space}-n.jpg` *(Ref 1)*. Instruct: *"Rotate the camera **90 degrees to the left** from Reference Image 1; the left edge of Reference Image 1 continues seamlessly onto the right edge of this frame; primary window daylight enters from the right."*

> **Automated Reference-Chaining in CLI:** `npm run tour:content -- --mode=plates --spaces=office` automatically generates `plate-office-n.jpg` first and passes it as **Reference Image 1** to Vertex Gemini Image / Gemini AI Studio / Fal Flux Pro Kontext when generating `e` (`+90° Right`), `s` (`180° Opposite`), and `w` (`-90° Left`).

### Visual & Camera Rules (Copy into Every Flow / Veo / Image Prompt)
- **Architectural Lens:** 24mm tilt-shift architectural cinema lens, camera locked at standing eye level (1.5m), dead-straight vertical lines, zero fisheye warp, zero watermarks, zero on-screen text.
- **Lighting & Color Grade:** Warm California coastal daylight / golden hour; wide-plank natural white oak flooring, warm alabaster lime-plaster walls, exposed Western Red Cedar ceiling beams, honed French limestone, unlacquered brass hardware, matte-black bronze Fleetwood glass frames.
- **Presenter Lock (`agent-elena-presenter.jpg`):** Elena Vance — poised luxury coastal real estate advisor in tailored cream coastal blazer over silk ivory blouse, warm approachable eye contact, calm subtle hand gestures, medium waist-up framing, tripod-locked architectural camera.
- **Video Format:** `16:9`, 1080p or 720p, H.264 MP4, 24fps or 30fps. **Mute or discard native audio on room-panning clips** (`clip-*-overview-*.mp4`) so they play cleanly underneath the single-channel room narration / Agent Sync audio.

### Voice & Audio Specs (ElevenLabs / Gemini TTS)
- **EN / ES / JA Narration & Agent:** Warm luxury architectural advisor, 140–150 WPM (unhurried, consultative). Target **38s–55s** per space overview MP3.
- **Thai (`th`) Studio Voice:** ElevenLabs `eleven_v3` (`output_format=mp3_44100_128`, `language_code: "th"`) or Google Gemini 2.5 Pro TTS (`th-TH`) with native Bangkok luxury advisor prosody.
- **Audio Format:** MP3 44.1 kHz / 128 kbps, normalized to −16 LUFS.

### Exact Drop-In Filenames (`public/media/property-tours/demo/`)
The player and publish script automatically wire these exact filenames:

| Asset Type | Exact Filename Pattern | Auto-Wired Behavior |
|---|---|---|
| Bespoke Still Plates (`0° / +90° R / 180° / -90° L`) | `plate-{space}-{n\|e\|s\|w}.jpg` (in `demo/plates/` or `demo/`) | Auto-picked up by `demoDeepContent.ts` (`n`=0° Anchor, `e`=+90° R, `s`=180°, `w`=-90° L) |
| 30s–60s Panning Clips (3–10/space) | `clip-{space}-overview-01-n.mp4` … `clip-{space}-overview-06-e.mp4` | Auto-sequenced 1:1 with audio by `overviewChoreography.ts` |
| Detailed Space Overview Audio | `narration-{space}-{en\|es\|ja\|th}.mp3` | Drives 30s–60s Voice Guide & pan timing |
| Agent Sync Audio (when separate) | `agent-{space}-{en\|es\|ja\|th}.mp3` | Used for lip-sync & fallback portrait guide |
| Multi-Part Agent Sync Video | `agent-sync-{space}-{lang}-part1.mp4`, `-part2.mp4`, `-part3.mp4`… | Auto-stitched by `npm run tour:publish-local` into `agent-sync-{space}-{lang}.mp4` |
| Deep-Dive Feature Audio (27 total) | `highlight-{highlightId}-{en\|es\|ja\|th}.mp3` | Plays on click from the Feature Deep-Dives rail |

> **One-Command Local Stitch & Vercel Blob Publish:**
> After dropping your generated MP4s, MP3s, and JPGs into `public/media/property-tours/demo/`:
> ```bash
> npm run tour:publish-local -- --dry-run   # preview stitch & upload plan
> npm run tour:publish-local                # stitch all -partN clips, upload to Vercel Blob CDN, update demoMediaUrls.ts
> ```

---

## Priority 1 — Brand-New Space #5: Remote Executive Office (`office`)

**Status:** Needs all 4 reference-locked 360° plates, 6 room-panning clips (**48s**), EN/ES/JA/TH narration MP3s, 3 deep-dive highlight MP3s, and Agent Sync videos.
**Target Overview Duration:** **46–50 seconds** (6 clips × 8s = **48s**)

### 1A. Reference-Locked 360° Still Keyframe Plates (Generate in Order `1 → 2 → 3 → 4`)
- **Input:** Plate 1 = text prompt only. Plates 2, 3, 4 = attach `plate-office-n.jpg` as **Reference Image 1** + camera-relative rotation prompt below.
- **Action:** Generate 4 × `16:9` 2K JPG stills in Imagen 3 / Gemini Image / Flux Kontext *(or run `npm run tour:content -- --mode=plates --spaces=office --upload-blob`)*.
- **Output:** Save to `public/media/property-tours/demo/plates/plate-office-{n,e,s,w}.jpg`.
- **Important:** Always generate **Plate 1 (`plate-office-n.jpg`) FIRST** so flooring planks, cedar ceiling beams, plaster walls, window frames, and daylight remain 100% locked around the room.

1. **`plate-office-n.jpg`** — **View 1 (`0° Base Anchor` — Hero Oceanfront Executive Desk)**
   - **Reference Images:** *None (this image becomes Reference Image 1 for the entire room)*
   - **Prompt:**
     > Base Anchor Plate (0° hero viewpoint): Ultra-photorealistic 16:9 architectural real estate photograph of a luxury oceanfront Remote Executive Office inside a modern coastal Malibu estate. Camera positioned at the exact center of the room at eye level (1.5m), looking straight ahead across a floating 9-foot rift-cut white oak executive desk with sleek minimal dual-monitor workstation toward floor-to-ceiling matte-black bronze-framed Fleetwood panoramic glass overlooking the Pacific Ocean. Wide-plank natural white oak flooring running left-to-right, exposed Western Red Cedar ceiling beams, warm alabaster lime-plaster side walls, warm golden coastal morning daylight entering from the panoramic window ahead. Shot on 24mm tilt-shift architectural lens, dead-straight vertical lines, Architectural Digest editorial quality, zero people, zero text or watermarks.

2. **`plate-office-e.jpg`** — **View 2 (`+90° Right` — Fluted Walnut Library & Broadcast Backdrop)**
   - **Reference Images:** **Reference Image 1 = `plate-office-n.jpg`**
   - **Prompt:**
     > Using Reference Image 1 as the exact same room and architectural continuity anchor, keep the camera standing in the exact same center spot at eye level (1.5m) and rotate the camera 90 degrees to the right (+90° clockwise). The right edge of Reference Image 1 (right end of the floating rift-cut white oak desk, floor-to-ceiling matte-black Fleetwood ocean window wall, wide-plank white oak floor boards, and exposed Western Red Cedar ceiling beams) continues seamlessly onto the left edge of this frame. Primary warm coastal daylight now enters from the left window wall. Centered on the newly revealed wall ahead is a bespoke floor-to-ceiling fluted American walnut library wall and broadcast-ready video conference backdrop with recessed warm 97-CRI LED shelf illumination, curated architectural books and ceramic sculptures, tailored cognac leather executive chair in the left foreground, and brushed brass Lutron keypad on warm alabaster lime-plaster wall. Exact same material palette, wood grain, ceiling height, and daylight grade as Reference Image 1. Shot on 24mm tilt-shift architectural lens, dead-straight verticals, zero people, zero text or watermarks.

3. **`plate-office-s.jpg`** — **View 3 (`180° Opposite` — STC-58 Acoustic Glass Entry & Espresso Bar)**
   - **Reference Images:** **Reference Image 1 = `plate-office-n.jpg`** *(+ optional Reference Image 2 = `plate-office-e.jpg` to lock the left-hand walnut corner)*
   - **Prompt:**
     > Using Reference Image 1 as the exact same room and architectural continuity anchor, keep the camera standing in the exact same center spot at eye level (1.5m) and rotate the camera 180 degrees directly opposite Reference Image 1 (90 degrees to the right of the fluted walnut library wall). The floor-to-ceiling Pacific ocean glass from Reference Image 1 is now directly behind the camera, casting soft, even frontal coastal daylight across the opposite wall. Match the exact wide-plank natural white oak flooring, exposed Western Red Cedar ceiling beams, warm alabaster lime-plaster walls, and matte-black bronze trim from Reference Image 1. The edge of the fluted walnut library wall wraps neatly along the far left corner; the main wall ahead features double-laminated acoustic matte-black steel-and-glass pocket entry doors (STC-58), a quiet cognac leather reading lounge chair, and a recessed Taj Mahal quartzite refreshment alcove with plumbed built-in espresso machine and under-counter beverage chiller. Shot on 24mm tilt-shift architectural lens, dead-straight verticals, zero people, zero text or watermarks.

4. **`plate-office-w.jpg`** — **View 4 (`-90° Left` — Private Blufftop Thinking Balcony)**
   - **Reference Images:** **Reference Image 1 = `plate-office-n.jpg`**
   - **Prompt:**
     > Using Reference Image 1 as the exact same room and architectural continuity anchor, keep the camera standing in the exact same center spot at eye level (1.5m) and rotate the camera 90 degrees to the left (-90° counter-clockwise from Reference Image 1). The left edge of Reference Image 1 (left end of the floating rift-cut white oak desk, corner of the matte-black Fleetwood ocean window wall, wide-plank white oak floor boards, and exposed Western Red Cedar ceiling beams) continues seamlessly onto the right edge of this frame. Primary warm coastal daylight enters from the ocean glass on the right. Ahead, matte-black corner-retracting Fleetwood glass sliders open wide onto a private cantilevered teak blufftop thinking balcony suspended over the Malibu Pacific coastline with two minimalist teak lounge chairs and tranquil ocean horizon. Exact same architectural finishes and lighting grade as Reference Image 1. Shot on 24mm tilt-shift architectural lens, dead-straight verticals, zero people, zero text or watermarks.

### 1B. Multi-Clip Room-Panning Video Sequence (6 Clips × 8s = 48s — Mute Native Audio)
- **Input:** Each matching `plate-office-{n,e,s,w}.jpg` from Step 1A as the **Start Frame** *(optionally add the next adjacent plate as the **End Frame** for 90° swivels)* + the camera prompt in the table below.
- **Action:** Generate 6 × 8-second `16:9` MP4 clips in Google Flow / Veo 3 / Kling with **native audio muted/removed** *(or run `npm run tour:content -- --mode=overview-clips --spaces=office --clips-per-space=6 --clip-duration=8 --upload-blob`)*.
- **Output:** Save to `public/media/property-tours/demo/clip-office-overview-01-n.mp4` … `clip-office-overview-06-e.mp4`.

| Clip # | Exact Filename | Start Frame (Viewpoint) | Time Window | Flow / Veo 3 Camera Prompt |
|---|---|---|---|---|
| 1 | `clip-office-overview-01-n.mp4` | `plate-office-n.jpg` *(0° Anchor)* | `0:00–0:08` | Slow, buttery-smooth gimbal push-in across the 9-foot floating white oak executive desk toward the panoramic Pacific Ocean horizon, gentle sunlight shimmer on the water, straight architectural verticals, zero people, zero text. |
| 2 | `clip-office-overview-02-e.mp4` | `plate-office-e.jpg` *(+90° Right)* | `0:08–0:16` | Smooth architectural horizontal pan from left to right across the floor-to-ceiling fluted American walnut library wall, revealing warm 97-CRI recessed shelf illumination and bespoke cabinetry, steady tripod glide, zero text. |
| 3 | `clip-office-overview-03-s.mp4` | `plate-office-s.jpg` *(180° Opposite)* | `0:16–0:24` | Slow architectural dolly glide across the rear entry wall from the double-laminated STC-58 acoustic glass pocket doors toward the recessed Taj Mahal quartzite espresso and sparkling water bar, crisp coastal daylight, zero text. |
| 4 | `clip-office-overview-04-w.mp4` | `plate-office-w.jpg` *(-90° Left)* | `0:24–0:32` | Smooth continuous gimbal glide drifting through the open corner glass sliders onto the private teak blufftop thinking balcony suspended above the Malibu coastline, gentle ocean breeze movement, zero text. |
| 5 | `clip-office-overview-05-n.mp4` | `plate-office-n.jpg` *(0° Anchor)* | `0:32–0:40` | Slow wide architectural arc sweeping across the full oceanfront executive workstation, showcasing the seamless transition between wide-plank white oak flooring, exposed cedar ceiling beams, and floor-to-ceiling ocean glass, zero text. |
| 6 | `clip-office-overview-06-e.mp4` | `plate-office-e.jpg` *(+90° Right)* | `0:40–0:48` | Subtle pull-back establishing shot framing the walnut broadcast library backdrop, Lutron brass keypad, and warm coastal afternoon light filling the quiet executive suite, zero text. |

### 1C. Detailed 46s Narration Scripts (`narration-office-{en,es,ja,th}.mp3`)
- **Input:** The 4 verbatim language scripts below (~46s spoken each).
- **Action:** Synthesize in ElevenLabs (`eleven_v3` for Thai; warm studio advisor voice for EN/ES/JA) → export `MP3 44.1 kHz / 128 kbps` *(or run `npm run tour:content -- --mode=audio --spaces=office --langs=en,es,ja,th --upload-blob`)*.
- **Output:** Save to `public/media/property-tours/demo/narration-office-{en,es,ja,th}.mp3`. *(Drives both the Voice Guide audio and the 48s auto-pan clip choreography!)*

- **English (`narration-office-en.mp3` · ~46s):**
  > Welcome to the Remote Executive Office — a true C-suite oceanfront sanctuary engineered for distraction-free global leadership. Beginning along the North panoramic window wall, a custom nine-foot rift-cut white oak desk floats directly above the Pacific horizon, wired with concealed floor power, dual ten-gigabit fiber, automatic Starlink failover, and a dedicated battery backup circuit. Panning East reveals the floor-to-ceiling fluted walnut library wall with museum-grade indirect shelving and a one-touch Lutron Video Call preset calibrated to ninety-seven CRI key lighting. Along the South wall, STC-58 acoustic double-laminated pocket doors block household sound completely beside a plumbed Taj Mahal quartzite espresso and sparkling water bar. Finally, the West corner glass sliders open onto a secluded cliffside thinking balcony suspended above the surf.

- **Español (`narration-office-es.mp3` · ~46s):**
  > Bienvenidos a la Oficina Ejecutiva Remota, un santuario privado frente al mar diseñado para líderes globales. Comenzando en el muro Norte, un escritorio flotante de roble blanco mira directamente al horizonte del Pacífico, equipado con doble fibra simétrica de diez gigabits, respaldo satelital Starlink y circuito de batería dedicado. Girando al Este se alza una biblioteca de nogal acanalado de piso a techo con iluminación frontal Lutron CRI-97 calibrada para videollamadas ejecutivas. En el muro Sur, puertas corredizas acústicas STC-58 aíslan por completo el ruido interior junto a una barra de cuarcita con cafetera espresso integrada. Y hacia el Oeste, los ventanales abren a un balcón privado frente al océano.

- **日本語 (`narration-office-ja.mp3` · ~46s):**
  > グローバルに活躍する経営層のために設計された、オーシャンフロントのエグゼクティブ・リモート書斎へようこそ。北面のパノラマ窓に沿って幅2.7メートルの特注ホワイトオーク執務デスクを配置し、10ギガ光回線・Starlink冗長化・専用蓄電池回路を完備しています。東面には床から天井までのウォールナット書棚と、演色性CRI97のLutron会議用ライティングを内蔵。南面はSTC-58防音ガラス扉が生活音を遮断し、給水式エスプレッソマシンを備えたクォーツァイトバーを併設。西面のコーナーガラス扉からは潮風を感じる専用バルコニーへ直接出られます。

- **ภาษาไทย (`narration-office-th.mp3` · ~46s):**
  > ยินดีต้อนรับสู่ห้องทำงานผู้บริหารวิวมหาสมุทร ซึ่งออกแบบมาเพื่อการทำงานระดับโลกอย่างแท้จริง เริ่มจากทิศเหนือ โต๊ะทำงานไม้โอ๊คขาวสั่งทำยาวเก้าฟุตหันรับวิวแปซิฟิกแบบพาโนรามา พร้อมผนังเก็บเสียงระดับ STC-58 ที่แยกความเงียบสงบออกจากโถงรับแขกอย่างสมบูรณ์ แพนสู่ทิศตะวันออกเพื่อชมชั้นหนังสือไม้วอลนัทเซาะร่องสูงจรดเพดานและไฟโหมดประชุมวิดีโอ CRI 97 ที่ควบคุมด้วยแผงลูทรอนเพียงปลายนิ้ว ทิศใต้ซ่อนบาร์เครื่องดื่มหินควอตไซต์พร้อมเครื่องชงเอสเปรสโซและระบบไฟเบอร์คู่ความเร็วสิบกิกะบิตสำรองด้วยดาวเทียมสตาร์ลิงก์ และปิดท้ายที่ทิศตะวันตก ประตูกระจกเปิดตรงสู่ระเบียงส่วนตัวริมหน้าผาสำหรับพักสายตาหรือรับสายสำคัญกลางลมทะเลค่ะ

### 1D. In-Scene Agent Sync Video (`agent-sync-office-{en,es,ja,th}.mp4`)
- **Input:** **Reference Image 1** = `public/images/property-tours/demo/agent-elena-presenter.jpg` + **Reference Image 2** = `plate-office-n.jpg` + the 4 dialogue parts below (~32s total).
- **Action:**
  - **English (`en`):** Generate 4 × 8s speaking clips in Flow / Veo 3 with Elena speaking on-camera (`agent-sync-office-en-part1.mp4` … `-part4.mp4`), then run `npm run tour:publish-local` to auto-stitch them into `agent-sync-office-en.mp4`.
  - **ES / JA / TH (Lip-Sync Shortcut):** No need to re-generate video in Flow! Once `agent-sync-office-en.mp4` exists, run `npm run tour:content -- --mode=agent-sync --spaces=office --langs=es,ja,th --upload-blob` to automatically lip-sync Elena's mouth to the Spanish, Japanese, and Thai studio voices.
- **Output:** Save parts to `public/media/property-tours/demo/agent-sync-office-en-part1.mp4` … `-part4.mp4` *(auto-stitches to `agent-sync-office-en.mp4` and uploads to Vercel Blob CDN)*.

- **Part 1 (`agent-sync-office-en-part1.mp4`, 0:00–0:08):**
  > Medium architectural shot of Elena Vance (reference image 1, tailored cream blazer) standing beside the floating oak desk inside the oceanfront Remote Executive Office (reference image 2), warm eye contact directly into camera: *"For remote founders and global executives, this dedicated oceanfront office is often the deciding room of the entire estate."*
- **Part 2 (`agent-sync-office-en-part2.mp4`, 0:08–0:16):**
  > Seamless continuation, subtle poised hand gesture toward the acoustic walls and desk: *"You have STC-58 acoustic isolation from the rest of the home, plus dual ten-gigabit fiber with automatic Starlink failover and battery backup."*
- **Part 3 (`agent-sync-office-en-part3.mp4`, 0:16–0:24):**
  > Seamless continuation, gesturing gracefully toward the walnut library backdrop and south bar: *"Behind the desk sits a tailored fluted walnut broadcast backdrop with ninety-seven CRI Lutron video lighting and a plumbed quartzite espresso bar."*
- **Part 4 (`agent-sync-office-en-part4.mp4`, 0:24–0:32):**
  > Seamless continuation, warm welcoming smile toward the ocean balcony: *"And right through those corner sliders is your own private bluff balcony for walking calls. Tap any highlight below for full workspace specs."*

### 1E. Office Deep-Dive Highlights (Audio-Only Chapters: 3 Features × 4 Languages = 12 MP3s)

- **What this powers in the player:** Beneath the Remote Executive Office stage, buyers see 3 clickable **Feature Deep-Dives** pills. Clicking a pill automatically pivots the room view to that feature's wall and plays a dedicated **15s–20s studio audio explanation** (no separate video clip is needed).
- **Input:** The 3 verbatim EN / ES / JA / TH scripts printed below (already synced in `src/lib/propertyTours/demoDeepContent.ts`).
- **Action (choose EITHER):**
  - **Option 1 — Automated CLI (Fastest, ~15 seconds for all 12 MP3s):**
    ```bash
    npm run tour:content -- --mode=audio --spaces=office --langs=en,es,ja,th --include-highlights --thai-engine=elevenlabs --upload-blob
    ```
  - **Option 2 — Manual TTS (ElevenLabs / Gemini TTS):** Paste each language script below into ElevenLabs (`eleven_v3` for Thai, warm studio advisor voice for EN/ES/JA), export as `MP3 44.1 kHz / 128 kbps`, save with the exact output filename below, then run `npm run tour:publish-local`.
- **Output Folder:** `public/media/property-tours/demo/` *(uploads to Vercel Blob CDN and auto-wires into `demoMediaUrls.ts`)*
  *(Optional note: if any highlight MP3 is not pre-rendered yet, the live app falls back automatically to `/api/property-tours/demo-audio` on first click — pre-rendering gives instant zero-latency playback.)*

#### Chapter 1 — Acoustic STC-58 Suite & Redundant 10-Gigabit Fiber *(auto-turns to View 1 / `0° Anchor`)*
| Lang | Exact Output Filename | Verbatim TTS Script (Input) |
|---|---|---|
| `en` | `highlight-office-acoustic-fiber-en.mp3` | Engineered for global founders and C-suite executives working across New York, London, and Tokyo time zones: STC-58 acoustic wall isolation blocks household noise completely, while dual ten-gigabit fiber lines with automatic Starlink failover and a dedicated battery backup circuit keep every board call uninterrupted. |
| `es` | `highlight-office-acoustic-fiber-es.mp3` | Diseñada para ejecutivos globales que operan entre Nueva York, Londres y Tokio: el aislamiento acústico STC-58 bloquea cualquier ruido interior, mientras la doble fibra de diez gigabits con respaldo Starlink y circuito de batería dedicado garantizan videollamadas sin interrupciones. |
| `ja` | `highlight-office-acoustic-fiber-ja.mp3` | ニューヨーク・ロンドン・東京と時差を超えて働く経営層のための設計です。STC-58の遮音壁が生活音を完全に遮断し、10ギガ光回線とStarlink自動切替、専用蓄電池回路により重要な役員会議も途切れることがありません。 |
| `th` | `highlight-office-acoustic-fiber-th.mp3` | ออกแบบมาเพื่อผู้บริหารและผู้ก่อตั้งธุรกิจที่ต้องประชุมข้ามโซนเวลาระหว่างนิวยอร์ก ลอนดอน และโตเกียว ด้วยผนังเก็บเสียงระดับ STC-58 ที่ตัดเสียงรบกวนภายในบ้านอย่างสิ้นเชิง พร้อมไฟเบอร์ความเร็วสูงคู่สิบกิกะบิต ระบบสำรองดาวเทียมสตาร์ลิงก์ และวงจรแบตเตอรี่สำรองเฉพาะห้องทำงานค่ะ |

#### Chapter 2 — Custom Walnut Library & Broadcast Video-Call Backdrop *(auto-turns to View 2 / `+90° Right`)*
| Lang | Exact Output Filename | Verbatim TTS Script (Input) |
|---|---|---|
| `en` | `highlight-office-walnut-backdrop-en.mp3` | Behind the floating nine-foot white oak executive desk rises a bespoke fluted walnut library wall with museum-grade indirect lighting. Tap the Video Call scene on the Lutron keypad to balance ninety-seven CRI key lighting and lower motorized sheer shades against ocean glare instantly. |
| `es` | `highlight-office-walnut-backdrop-es.mp3` | Detrás del escritorio flotante de roble blanco se alza una biblioteca de nogal acanalado a medida con iluminación cálida. Con un toque en el panel Lutron, la escena de videollamada equilibra la luz frontal CRI-97 y baja persianas motorizadas contra el reflejo solar. |
| `ja` | `highlight-office-walnut-backdrop-ja.mp3` | 幅2.7メートルの特注オークデスクの背後には、美しいリブ加工ウォールナット書棚を配置。Lutronのワンタッチ設定で演色性CRI97の会議照明と電動シェードが連動し、海面の反射を抑えた理想的な映像環境を整えます。 |
| `th` | `highlight-office-walnut-backdrop-th.mp3` | ด้านหลังโต๊ะผู้บริหารไม้โอ๊คขาวยาวเก้าฟุต คือผนังชั้นหนังสือไม้วอลนัทเซาะร่องสั่งทำพร้อมไฟซ่อนระดับพิพิธภัณฑ์ เพียงแตะโหมดประชุมวิดีโอบนแผงลูทรอน แสงไฟ CRI 97 และม่านไฟฟ้ากรองแสงทะเลจะปรับสมดุลให้ภาพคมชัดระดับสตูดิโอทันทีค่ะ |

#### Chapter 3 — Private Oceanfront Balcony & Built-In Espresso Bar *(auto-turns to View 4 / `-90° Left`)*
| Lang | Exact Output Filename | Verbatim TTS Script (Input) |
|---|---|---|
| `en` | `highlight-office-private-balcony-en.mp3` | Step straight from your desk onto a private cliffside thinking balcony suspended above the Pacific — ideal for taking walking calls in fresh ocean air. Just inside the south alcove sits a built-in quartzite refreshment bar with plumbed espresso, sparkling water tap, and under-counter beverage chiller. |
| `es` | `highlight-office-private-balcony-es.mp3` | Salga directamente desde su escritorio hacia un balcón privado frente al Pacífico para atender llamadas con brisa marina. Al interior, un nicho en cuarcita integra cafetera espresso conectada a red, agua con gas y enfriador bajo cubierta. |
| `ja` | `highlight-office-private-balcony-ja.mp3` | デスクから一歩外へ出れば太平洋を望む専用バルコニー。潮風を感じながらの電話やリフレッシュに最適です。室内のアルコーブには給水式エスプレッソマシン、炭酸水タップ、冷蔵ドロワーを備えたバーを内蔵しています。 |
| `th` | `highlight-office-private-balcony-th.mp3` | ก้าวจากโต๊ะทำงานออกสู่ระเบียงส่วนตัวเหนือหน้าผามหาสมุทรแปซิฟิก เหมาะสำหรับเดินคุยสายสำคัญท่ามกลางสายลมทะเล และภายในมุมทิศใต้ยังมีบาร์หินควอตไซต์พร้อมเครื่องชงเอสเปรสโซต่อท่อน้ำตรง น้ำแร่โซดา และตู้แช่เย็นใต้เคาน์เตอร์ครบครันค่ะ |

---

## Priority 2 — Deep-Dive Spaces #7, #8, #9 (`features`, `neighborhood`, `schools`)

> **Already Live on Vercel Blob CDN:** All 12 bespoke 2K plates (`plate-{features,neighborhood,schools}-{n,e,s,w}.jpg`), all Thai studio audio tracks, and all 3 Thai Agent Sync MP4s!
> **What to Generate:** 6 room-panning clips per space (**48s/space**) + upgraded 45s–48s EN / ES / JA narration MP3s + EN / ES / JA Agent Sync videos.

### Space #7: Home Features & Smart Systems (`features` · 48s · 6 Clips)
*Reference Plates (already on CDN / `demo/plates/`):* `plate-features-n.jpg` (Wine Vault), `plate-features-e.jpg` (Wellness Sauna/Cold Plunge), `plate-features-s.jpg` (16 kW Solar/Lutron Twilight), `plate-features-w.jpg` (316 Marine Glazing/HEPA).

| Clip # | Exact Filename | Start Plate | Flow / Veo 3 Camera Prompt (8s each, Mute Audio) |
|---|---|---|---|
| 1 | `clip-features-overview-01-n.mp4` | `plate-features-n.jpg` | Slow cinematic push-in toward the illuminated 500-bottle frameless glass wine vault and bookmatched Taj Mahal quartzite tasting bar, subtle warm LED reflections across glass bottles, zero text. |
| 2 | `clip-features-overview-02-e.mp4` | `plate-features-e.jpg` | Smooth architectural horizontal pan across the private wellness pavilion from the Western Red Cedar Finnish sauna to the basalt cold-plunge tub and sunlit coastal gym, warm golden light, zero text. |
| 3 | `clip-features-overview-03-s.mp4` | `plate-features-s.jpg` | Slow twilight architectural elevation glide showing the seamless low-profile 16 kW roof solar array, glowing Lutron coastal landscape lighting, and illuminated infinity pool deck, zero text. |
| 4 | `clip-features-overview-04-w.mp4` | `plate-features-w.jpg` | Smooth tracking glide along the gallery corridor showcasing 14-foot bronze-anodized Fleetwood marine-grade sliders, brushed brass Lutron keypad, and seamless recessed linear HVAC vents, zero text. |
| 5 | `clip-features-overview-05-n.mp4` | `plate-features-n.jpg` | Slow lateral detail pan across the rift-cut white oak wine racking, unlacquered brass bar faucet, and quartzite waterfall veining, museum-grade architectural cinema, zero text. |
| 6 | `clip-features-overview-06-e.mp4` | `plate-features-e.jpg` | Gentle pull-back establishing glide framing the indoor-outdoor wellness spa opening to coastal breezes and olive landscaping, calm resort serenity, zero text. |

- **Detailed EN Narration (`narration-features-en.mp3` · ~48s):**
  > Beyond surface design, true estate pedigree lives inside the bespoke features and invisible engineering built into every wall. Starting along the North wall, inspect the climate-controlled, UV-shielded 500-bottle glass wine vault and bookmatched Taj Mahal quartzite tasting bar. Panning East reveals the private wellness sanctuary with a Western Red Cedar infrared sauna, cold-plunge alcove, and sunlit ocean-breeze gym. Along the South facade, a concealed 16-kilowatt solar array pairs with 40 kilowatt-hours of whole-home battery storage and Lutron HomeWorks lighting automation. Finally, the West architectural detail highlights 316 marine-grade stainless steel hardware, double-glazed acoustic glass, and hospital-grade whole-home HEPA air filtration.

---

### Space #8: Neighborhood & Beaches (`neighborhood` · 46s · 6 Clips)
*Reference Plates (already on CDN / `demo/plates/`):* `plate-neighborhood-n.jpg` (Point Dume & Zuma Cove), `plate-neighborhood-e.jpg` (Malibu Country Mart & Dining), `plate-neighborhood-s.jpg` (Santa Monica Mountain Trails), `plate-neighborhood-w.jpg` (PCH to Santa Monica & LAX).

| Clip # | Exact Filename | Start Plate | Flow / Veo 3 Camera Prompt (8s each, Mute Audio) |
|---|---|---|---|
| 1 | `clip-neighborhood-overview-01-n.mp4` | `plate-neighborhood-n.jpg` | Sweeping golden-hour coastal drone glide along the Malibu Point Dume bluff looking down at the deeded footpath curving toward turquoise Pacific surf and uncrowded golden sand, zero text. |
| 2 | `clip-neighborhood-overview-02-e.mp4` | `plate-neighborhood-e.jpg` | Smooth golden-hour lifestyle gimbal glide through the sunlit Malibu coastal village courtyard beneath olive trees, cedar pergolas, boutique shops, and outdoor sunset dining patios, zero text. |
| 3 | `clip-neighborhood-overview-03-s.mp4` | `plate-neighborhood-s.jpg` | Slow cinematic aerial rise over sunlit Santa Monica Mountains coastal ridge trails looking back down across green canyons to the sparkling blue Pacific Ocean, zero text. |
| 4 | `clip-neighborhood-overview-04-w.mp4` | `plate-neighborhood-w.jpg` | Smooth elevated golden-hour coastal glide looking south along scenic Pacific Coast Highway curving beside the oceanfront toward Santa Monica Bay in the distance, palm silhouettes, zero text. |
| 5 | `clip-neighborhood-overview-05-n.mp4` | `plate-neighborhood-n.jpg` | Gentle low-altitude hover glide over rolling turquoise swells and golden cove sand at Point Dume & Zuma Beach during calm California golden hour, zero text. |
| 6 | `clip-neighborhood-overview-06-e.mp4` | `plate-neighborhood-e.jpg` | Warm twilight architectural glide across glowing coastal dining terraces and olive-lined walkways capturing Malibu’s relaxed luxury village atmosphere, zero text. |

- **Detailed EN Narration (`narration-neighborhood-en.mp3` · ~46s):**
  > Step beyond the private gates into one of coastal California’s most coveted daily rhythms. Looking North along the bluff, a deeded four-minute footpath descends directly to sheltered golden sand at Point Dume and Zuma Beach for morning swims, paddleboarding, and sunset surf. Eight minutes East brings you to Malibu Country Mart, Nobu Malibu, farm-to-table cafes, Whole Foods, and Erewhon organic market. Five minutes South rise the scenic Santa Monica Mountains with ocean-view ridge hiking, cycling, and equestrian trails. And facing West along Pacific Coast Highway, you enjoy effortless regional reach: twenty-five minutes to Santa Monica, thirty-eight minutes to LAX international departures, and thirty-five minutes to Van Nuys private aviation.

---

### Space #9: Top Schools & Community (`schools` · 46s · 6 Clips)
*Reference Plates (already on CDN / `demo/plates/`):* `plate-schools-n.jpg` (Webster / Point Dume Elementary), `plate-schools-e.jpg` (Malibu High STEM Campus), `plate-schools-s.jpg` (Pepperdine Coastal University), `plate-schools-w.jpg` (Malibu Bluffs Park).

| Clip # | Exact Filename | Start Plate | Flow / Veo 3 Camera Prompt (8s each, Mute Audio) |
|---|---|---|---|
| 1 | `clip-schools-overview-01-n.mp4` | `plate-schools-n.jpg` | Warm sunlit architectural dolly glide through a modern California coastal elementary school courtyard with open-air timber shade structures, native gardens, and glass STEM classrooms under blue skies, zero text. |
| 2 | `clip-schools-overview-02-e.mp4` | `plate-schools-e.jpg` | Smooth elevated architectural pan across a contemporary coastal Malibu high school STEM and marine science campus with glass learning pavilions and sunlit athletic fields overlooking ocean hills, zero text. |
| 3 | `clip-schools-overview-03-s.mp4` | `plate-schools-s.jpg` | Sweeping golden-hour aerial glide over a hillside coastal California university campus with terraced green lawns, palm-lined walkways, and panoramic Pacific Ocean horizon views, zero text. |
| 4 | `clip-schools-overview-04-w.mp4` | `plate-schools-w.jpg` | Smooth afternoon gimbal glide over manicured green coastal park fields and shaded cedar picnic pavilions overlooking the Pacific Ocean at Malibu Bluffs Park, warm golden sunset light, zero text. |
| 5 | `clip-schools-overview-05-n.mp4` | `plate-schools-n.jpg` | Slow establishing tilt-up from lush coastal botanical walkways toward sunlit modern timber-and-glass learning pavilions nestled beneath the Malibu foothills, zero text. |
| 6 | `clip-schools-overview-06-w.mp4` | `plate-schools-w.jpg` | Calm wide panoramic ocean-bluff pan capturing the peaceful, low-density family coastal neighborhood curving toward the Pacific sunset, zero text. |

- **Detailed EN Narration (`narration-schools-en.mp3` · ~46s):**
  > For families and long-term investors alike, top-rated schools are the single strongest anchor of enduring neighborhood value. Served by the award-winning Santa Monica-Malibu Unified School District, our North view highlights California Distinguished elementary campuses — Webster and Point Dume Elementary, rated nine out of ten and just six minutes away with intimate class sizes. Panning East brings you seven minutes from Malibu Middle and High School’s celebrated STEM, marine biology, arts, and championship coastal athletics campus. Ten minutes South down the coastline sits Pepperdine University, bringing collegiate performing arts and lecture series close to home. Finally, our West angle showcases Malibu Bluffs Park athletic fields, Zuma Beach Junior Lifeguards, and convenient private-academy shuttle routes.

---

## Priority 3 — Upgraded 30s–60s Multi-Clip Overviews for Spaces #1–#4 & #6

> All 5 original spaces ALREADY have upgraded **45s–50s** detailed EN / ES / JA / TH scripts wired in `hostingPolicy.ts` & `tourNarration.ts`, and automatically sequence their existing 4–8 clips (`N/E/S/W` + 90° gimbal pans + feature clips) in `overviewChoreography.ts`!
> Use the shot lists below if you want to generate dedicated **6-clip × 8s = 48s** matched pan sequences and refresh the older 15s–20s EN/ES/JA/TH audio tracks to match the new 45s–50s scripts.

### Space #1: Coastal Aerial & Arrival (`aerial` · 45s · 6 Clips)
- **Existing Clips Ready to Reuse:** `clip-aerial-approach-golden.mp4`, `clip-curb-appeal-arrival.mp4`, `clip-aerial-to-great-room.mp4`, `clip-terrace-addition-infinity_pool.mp4`
- **Optional 2 Additional 8s Clips for Full 48s Sequence:**
  - `clip-aerial-overview-05-n.mp4`: High golden-hour drone orbit showcasing the full 0.68-acre double-gated bluff parcel and deeded beach footpath descending to Malibu sand.
  - `clip-aerial-overview-06-w.mp4`: Slow sunset hover looking due west across the infinity edge toward the glowing Pacific horizon.
- **Upgraded 45s EN Script (`narration-aerial-en.mp3`):**
  > Welcome to 742 Oceanfront Terrace in Malibu — a newly reimagined 6,240-square-foot coastal architectural estate perched on 0.68 private acres directly above the Pacific bluff. As we pan across the grounds, notice first along the North bluff edge the zero-edge cantilevered infinity pool and deeded four-minute private trail descending to uncrowded golden sand. Turning East reveals the double-gated cedar and blackened-steel motor court with coastal olive groves, a three-car garage, and dual eighty-amp EV chargers. Facing South exposes the clean architectural axis linking the arrival gallery straight through the Great Room to the horizon, while the West exposure captures unobstructed California sunsets year-round across the illuminated twilight deck.

### Space #2: Oceanfront Great Room (`great-room` · 50s · 6–8 Clips)
- **Existing Clips Already Forming an 8-Clip Sequence (`~50s`!):**
  1. `clip-great-room-redesign-coastal.mp4` (North hero)
  2. `clip-great-room-n-to-e.mp4` (Pan N→E)
  3. East Limestone Fireplace (`great-room-e-coastal.jpg` — optional new 8s pan `clip-great-room-overview-03-e.mp4`)
  4. `clip-great-room-e-to-s.mp4` (Pan E→S)
  5. South Floating Staircase (`great-room-s-coastal.jpg` — optional new 8s pan `clip-great-room-overview-05-s.mp4`)
  6. `clip-great-room-s-to-w.mp4` (Pan S→W)
  7. `clip-great-room-w-to-n.mp4` (Pan W→N)
  8. `clip-great-room-addition-wine_cellar_bar.mp4` (Feature spotlight)
- **Upgraded 50s EN Script (`narration-great-room-en.mp3`):**
  > Step into the Oceanfront Great Room — the architectural centerpiece of the residence. Starting along the North panoramic glass wall, fourteen-foot motorized Fleetwood pocket sliders retract completely into the structure at the touch of a Lutron keypad, merging the wide-plank white oak lounge with the infinity terrace and Pacific horizon. As the camera pans East, take in the floor-to-ceiling honed French limestone hearth, rift-cut oak built-ins, and pre-plumbed entertaining niche engineered for a custom 400-bottle glass wine wall. Turning South reveals the sculptural floating white oak staircase and double-height gallery foyer, while the West sightline sweeps effortlessly across the open dining pavilion into the Chef Kitchen — comfortably hosting thirty-five guests or quiet family evenings.

### Space #3: Chef's Kitchen Remodel (`kitchen` · 45s · 6 Clips)
- **Existing Clips:** `clip-kitchen-redesign-remodel.mp4`, `clip-kitchen-event-private_dinner.mp4`, `clip-great-room-addition-wine_cellar_bar.mp4`
- **Reference-Locked 360° Still Plates (Pre-Construction / Remodel Continuity — attach `kitchen-n-remodel.jpg` as Reference Image 1):**
  - `0° Base Anchor`: `kitchen-n-remodel.jpg` *(existing — 12-ft bookmatched Taj Mahal quartzite waterfall island, rift-cut oak cabinetry, ocean glass ahead)*.
  - `+90° Right`: Attach `kitchen-n-remodel.jpg` *(Ref 1)* → *"Stand in the exact same center spot (eye level 1.5m) and rotate the camera 90 degrees to the right from Reference Image 1; right edge of the waterfall island continues onto the left edge; frame the dining pavilion sightline and floor-to-ceiling ocean sliders on the left."*
  - `180° Opposite`: Attach `kitchen-n-remodel.jpg` *(Ref 1)* → *"Rotate the camera 180 degrees directly opposite Reference Image 1; ocean daylight enters from behind the camera, illuminating the concealed butler's scullery pocket millwork, panel-ready Sub-Zero refrigeration, and 48-inch Wolf dual-fuel range."*
  - `-90° Left`: Attach `kitchen-n-remodel.jpg` *(Ref 1)* → *"Rotate the camera 90 degrees to the left from Reference Image 1; left edge of the waterfall island continues onto the right edge; reveal the matte-black Fleetwood sliders opening directly onto the oceanfront pool deck."*
- **Recommended 3 New 8s Clips (`clip-kitchen-overview-01-n.mp4` … `06-e.mp4`):**
  1. Slow pan across the 12-ft bookmatched Taj Mahal quartzite waterfall island & brass fixtures (`kitchen-n-remodel.jpg`, `0° Anchor`).
  2. Smooth glide toward the concealed butler's scullery pocket doors, Sub-Zero refrigeration, and 48-inch Wolf range (`180° Opposite` plate).
  3. Wide architectural pan sweeping from the island across the dining pavilion toward the open Pacific sliders (`+90° Right` → `-90° Left`).
- **Upgraded 45s EN Script (`narration-kitchen-en.mp3`):**
  > Step into the Chef's Kitchen, where discerning buyers and investors unlock the strongest immediate equity. Anchoring the North view is a twelve-foot bookmatched Taj Mahal quartzite waterfall island framed by rift-cut white oak inset cabinetry, unlacquered brass hardware, and seating for six. Tucked behind seamless pocket millwork sits a dedicated butler's scullery equipped with panel-ready Sub-Zero refrigeration, a forty-eight-inch Wolf dual-fuel range, and twin Miele dishwashers. Panning East connects directly across the dining table so hosts remain part of every conversation; South frames the limestone fireplace; and West opens straight onto the oceanfront pool deck. Drag Compare anytime to inspect the unaltered existing kitchen with zero structural walls moved.

### Space #4: Primary Ocean Suite (`primary-suite` · 45s · 6 Clips)
- **Existing Clips:** `clip-primary-suite-morning.mp4`
- **Reference-Locked 360° Still Plates (Attach `primary-suite-ocean.jpg` as Reference Image 1 so flooring, cedar ceiling beams, and sunrise daylight stay locked):**
  - `0° Base Anchor`: `primary-suite-ocean.jpg` *(existing — king platform bed facing corner-retracting glass sliders onto cantilevered ocean balcony)*.
  - `+90° Right`: Attach `primary-suite-ocean.jpg` *(Ref 1)* → *"Stand in the exact same center spot (eye level 1.5m) and rotate the camera 90 degrees to the right from Reference Image 1; right edge of the bed and panoramic ocean window continue onto the left edge; sunrise light enters from the left across a private honed French limestone fireplace and sunlit boucle reading lounge."*
  - `180° Opposite`: Attach `primary-suite-ocean.jpg` *(Ref 1)* → *"Rotate the camera 180 degrees directly opposite Reference Image 1; panoramic ocean sunrise light now comes from directly behind the camera, illuminating the private white-oak art gallery corridor leading into dual rift-cut oak boutique walk-in dressing closets."*
  - `-90° Left`: Attach `primary-suite-ocean.jpg` *(Ref 1)* → *"Rotate the camera 90 degrees to the left from Reference Image 1; left edge of the corner ocean sliders continues onto the right edge; reveal the open threshold into the spa-caliber primary bath with radiant heated travertine slabs, freestanding ocean-view soaking tub, and brushed brass rain shower."*
- **Recommended 5 New 8s Clips (`clip-primary-suite-overview-01-n.mp4` … `06-e.mp4`):**
  1. `01-n` *(0° Anchor)*: Golden sunrise push-in from the king platform bed through open corner sliders onto the cantilevered ocean balcony (`primary-suite-ocean.jpg`).
  2. `02-e` *(+90° Right)*: Slow horizontal pan across the suite's private honed French limestone fireplace and sunlit boucle reading corner.
  3. `03-s` *(180° Opposite)*: Smooth glide down the private oak art gallery into custom rift-cut oak walk-in dressing closets.
  4. `04-w` *(-90° Left)*: Spa bath reveal — radiant heated travertine slabs, freestanding ocean-view soaking tub, brushed brass rain shower.
  5. `05-n` *(0° Anchor)*: Elevated corner view from the private cliffside balcony looking along the golden Malibu coastline.
  6. `06-e` *(+90° Right)*: Calm pull-back framing the exposed Western Red Cedar ceiling beams and serene acoustic retreat layout.
- **Upgraded 45s EN Script (`narration-primary-suite-en.mp3`):**
  > Wake up suspended above the Pacific in the Primary Ocean Suite, acoustically separated into its own serene coastal wing. Facing North, corner-retracting black-framed glass walls open directly onto a private cantilevered sunrise balcony framed by wide-plank white oak floors and warm exposed cedar ceiling beams. Panning East reveals a private honed limestone fireplace and sunlit lounge reading corner tailored for quiet mornings. Turning South leads through a private art gallery into dual boutique walk-in dressing closets and a spa-caliber primary bath featuring radiant heated travertine slabs, steam shower, and an ocean-view soaking tub — while the West exposure sweeps along the elevated Malibu coastline.

### Space #6: Infinity Pool & Guest Casita Terrace (`terrace` · 46s · 6 Clips)
- **Existing Clips:** `clip-terrace-addition-infinity_pool.mp4`, `clip-terrace-addition-adu_casita.mp4`, `clip-great-room-event-cocktail_party.mp4`
- **Reference-Locked 360° Still Plates (Attach `pool-n-twilight.jpg` as Reference Image 1 to lock twilight sky grade, pool water reflections, and travertine coping):**
  - `0° Base Anchor`: `pool-n-twilight.jpg` *(existing — 52-foot saltwater infinity edge merging into the Pacific twilight horizon)*.
  - `+90° Right`: Attach `pool-n-twilight.jpg` *(Ref 1)* → *"Stand in the same terrace center spot (eye level 1.5m) and rotate 90 degrees to the right from Reference Image 1; right edge of the infinity pool coping continues onto the left edge; frame the level poolside expansion pad and glass-walled 650-sq-ft Guest Casita / ADU pavilion under the exact same twilight sky."*
  - `180° Opposite`: Attach `pool-n-twilight.jpg` *(Ref 1)* → *"Rotate 180 degrees directly opposite Reference Image 1 looking back toward the glowing modern Malibu estate facade, open 14-foot Fleetwood Great Room sliders, and Chef Kitchen serving island under warm Lutron architectural lighting."*
  - `-90° Left`: Attach `pool-n-twilight.jpg` *(Ref 1)* → *"Rotate 90 degrees to the left from Reference Image 1; left edge of the infinity pool deck continues onto the right edge; reveal the sunken Western Red Cedar firepit, motorized louvered dining pergola, and marine-grade outdoor kitchen overlooking sunset surf."*
- **Recommended 3 New 8s Clips:**
  1. Low water-level glide along the 52-foot saltwater infinity edge merging into the Pacific twilight horizon (`pool-n-twilight.jpg`, `0° Anchor`).
  2. Smooth pan across the poolside level pad highlighting the 650-sq-ft glass-walled Guest Casita / ADU pavilion (`addition-adu-cabana.jpg`, `+90° Right`).
  3. Evening architectural pan over the sunken Western Red Cedar firepit, motorized louvered dining pergola, and marine-grade outdoor kitchen (`-90° Left`).
- **Upgraded 46s EN Script (`narration-terrace-en.mp3`):**
  > Step out onto the zero-edge infinity terrace — an expansive resort deck perched above the Pacific on two-thirds of an acre of rare level oceanfront land. Facing North, the fifty-two-foot heated saltwater infinity pool with Baja sun shelf and integrated jetted spa blurs directly into the twilight horizon. Panning East reveals the level poolside expansion pad zoned for a detached 650-square-foot glass-walled Guest Casita or ADU pavilion — toggle Additions to inspect this concept live. Looking South connects seamlessly straight back into the Chef Kitchen serving island, while the West deck wraps around a sunken Western Red Cedar firepit, motorized louvered dining pergola, and marine-grade outdoor kitchen built for sunset entertaining.

---

## Automated CLI Helpers (Run Anytime)

### Option A — Generate via API Script (`npm run tour:content`)
```bash
# Check current 9-space CDN coverage
npm run tour:content -- --mode=audit

# Generate the 4 Remote Executive Office plates (2K, 16:9)
npm run tour:content -- --mode=plates --spaces=office --upload-blob

# Refresh all 9 spaces' 30s-60s detailed audio + 27 deep-dive chapters (EN/ES/JA/TH)
npm run tour:content -- --mode=audio --langs=en,es,ja,th --include-highlights --thai-engine=elevenlabs --force --upload-blob

# Generate 6 architectural room-panning clips per space (6 × 8s = 48s/space)
npm run tour:content -- --mode=overview-clips --spaces=office,features,neighborhood,schools --clips-per-space=6 --clip-duration=8 --upload-blob

# Generate & lip-sync In-Scene Agent Sync videos for Remote Executive Office
npm run tour:content -- --mode=agent-sync --spaces=office --langs=en,es,ja,th --generate-base-veo --upload-blob
```

### Option B — Generate Manually in Flow / Veo / ElevenLabs, Then Stitch & Publish Locally (`npm run tour:publish-local`)
1. Drop your generated files into `public/media/property-tours/demo/` (and optional plates in `public/media/property-tours/demo/plates/`).
2. Name multi-part Veo videos with `-part1.mp4`, `-part2.mp4`, `-part3.mp4`… (e.g. `agent-sync-office-en-part1.mp4` … `part4.mp4`).
3. Run:
```bash
npm run tour:publish-local -- --dry-run
npm run tour:publish-local
```
This automatically stitches every `-partN.mp4` sequence with FFmpeg (`faststart` web-optimized H.264/AAC), uploads every new `.mp4`, `.mp3`, and `.jpg` to **Vercel Blob CDN**, and updates `src/lib/propertyTours/demoMediaUrls.ts`!

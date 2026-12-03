# SceneFlow Series Publishing & Premiere Hub — Product & Engineering Blueprint

**Status:** Approved Strategic Direction (Supersedes `docs/LIVING_LEGACY_TREE_BLUEPRINT.md`)
**Applies To:** All SceneFlow Series Studio productions — **Family Legacy & Video Memoir Series**, **Creator & Indie Web Series**, **Founder / Brand Docuseries**, and **White-Label Studio Productions**
**Google Cloud / YouTube Flywheel:** `Vertex AI (Gemini, Imagen 4, Veo 3.1 + EXT)` → `Cloud Run (4K FFmpeg & MLA Muxing)` → `GCS Continuity Vault` → `YouTube Data API v3 (Multi-Playlist Series Sync & Multi-Language Audio)`
**Codebase Reuse:** Builds directly on existing project-level publishing pipelines (`youtubeClient.ts`, `facebookClient.ts`, `tiktokClient.ts`, `youtubeMetadataGenerator.ts`, `PublishingPackageShipTab.tsx`), Series Studio & Continuity Library (`Series.ts`, `SeriesReferenceLibraryPanel.tsx`, `ReferenceTransferDialog.tsx`, `SeriesShareView.tsx`), Client Intake (`/intake/[token]`), and Resend double-opt-in email infrastructure (`resendClient.ts`, `waitlistConfirm.ts`).

---

## 1. Executive Summary & Strategic Rationale

### Why This Replaces the "Living Legacy Tree" Concept
A red-team review of the earlier *Living Legacy Tree™* proposal identified fatal structural flaws when compared against **SceneFlow Immersive Tour™**:
- **Day-1 Cold-Start Failure:** A real estate tour is 100% populated on Day 1 by one motivated commercial actor. A family tree after 1 video memoir is 1 populated node and 7 empty placeholders—an objectively worse UX than dropping a video link into an existing Private Facebook Group, YouTube playlist, or WhatsApp chat.
- **Social Media Substitution:** Relatives are already logged into YouTube, Facebook, and WhatsApp with native comments, replies, and TV casting at `$0/yr`. Charging `$99–$149/yr` for standalone tree hosting creates renewal churn and hostage friction.
- **Consumer-Social Engineering Sinkhole:** Blended/divorced family graphs, steward moderation queues, Stripe Connect group chip-in pools, and elderly mobile recorders pull engineering away from SceneFlow's core moat (AI video continuity & cinematic production).

### The Winning Strategy: Continuity-Locked Series + Native Social Distribution
Instead of competing against social platforms, **SceneFlow Series Publishing & Premiere Hub** pairs SceneFlow's **Shared Series Continuity Library** with an end-to-end **multi-episode distribution, client handoff, and audience notification engine** that rides directly on top of YouTube, Facebook, TikTok, and WhatsApp:

1. **Compounding Continuity Moat (Without Cannibalizing Credits):** Every episode inherits locked Cast, Locations, Props, Aesthetic, and source archival photos from the **Series Continuity Library**, delivering visual cohesion across episodes while generating full recurring Vertex AI + Cloud Run compute on every new story.
2. **YouTube-Native Multi-Playlist Publishing & Viral Series Join Codes:** Publishes cohesive episodes into a dedicated YouTube channel (e.g., a Family Brand Account) organized into **multiple playlists** (Master + Branch and/or Era), with auto-generated chapter timestamps, Multi-Language Audio (MLA), and an embedded **White-Label Series Join Link + Code** that brings the next family member back into the pipeline.
3. **Zero-Login Client Publish Handoff (`/deliver/[handoffToken]`):** Solves the white-label *"Who publishes the video?"* problem cleanly—allowing the **Family Steward** (or client) to preview, connect their YouTube Brand Account once, and click **Publish** without a SceneFlow login or password sharing.
4. **Multilingual Series Premiere Hub & Subscriber Alerts (`/s/series/[token]`):** Closes YouTube's `Unlisted` notification blind spot by letting relatives and fans subscribe in their **preferred language** and receive localized Episode Premiere Emails + 1-tap WhatsApp / Private Facebook Group share packs.

---

## 2. End-to-End Family & White-Label Series Workflow

This workflow optimizes the B2B2C white-label journey while using the exact same underlying primitives as self-serve creator series:

1. **Episode 1 Commission & Series Creation (Family Steward):**
   - Family Member #1 (the **Family Steward**, e.g., *John*) commissions Grandad's memoir via the white-label studio's intake portal (`/intake/[token]`).
   - Inside SceneFlow, the PM initializes a **Family Series** (*"The Anderson Family Stories"*) in `family_legacy` mode, locking family Cast, Locations, Props, and visual Aesthetic in the **Series Continuity Library**.
   - SceneFlow generates a human-friendly **Series Join Code** (e.g., `ANDERSON-4821`) and a white-label intake referral URL (`https://[studio-domain]/intake/[studioSlug]?seriesCode=ANDERSON-4821`).
2. **One-Time Family YouTube Channel & Multi-Playlist Setup:**
   - Upon Episode 1 completion, the PM sends John a white-label **Client Delivery & Publish Link** (`/deliver/[handoffToken]`).
   - A 30-second guided card recommends creating a free **YouTube Brand Account** (*"The Anderson Family Stories"*) rather than mixing family memoirs into John's personal YouTube account—enabling multiple family Managers for multi-generational permanence.
   - John connects the Brand Account via Google OAuth (stored scoped strictly to `series_channel_bindings`) and selects a playlist organization preset (or custom playlists):
     - **Master Playlist (Auto):** `All Family Chapters`
     - **By Family Branch (Optional):** `Grandparents`, `Parents`, `Aunts & Uncles`, `Siblings & Cousins`, `Celebrations & Tributes`
     - **By Time Period / Era (Optional):** `1930s–1950s Roots`, `1960s–1970s`, `1980s–1990s`, `2000s–Present`
   - Because YouTube allows one video to belong to **multiple playlists**, Grandad's memoir is automatically added to `All Family Chapters` **and** `Grandparents` (and/or `1940s–1960s`).
3. **Auto-Packaged YouTube Publish + Embedded Series Join Code:**
   - SceneFlow's backend streams the 4K master directly from GCS / Vercel Blob to YouTube Data API v3 (zero multi-gigabyte download/re-upload on the family's home internet), applies the cohesive episode thumbnail, uploads Multi-Language Audio (MLA) tracks & captions, sets `Unlisted` privacy, and writes the auto-generated description:
     - Warm episode summary + **deterministic Chapter Timestamps** (`00:00`, `02:14`, `05:32`…)
     - Link to the **Series Premiere Hub** (`/s/series/[token]`) where relatives subscribe for new episodes in their preferred language
     - **Viral Expansion Footer:** *"Want to preserve another relative's story in The Anderson Family Series? Request a chapter at `https://stories.lifefocus.com/join/ANDERSON-4821` (Series Code: `ANDERSON-4821`)."*
4. **Next Family Member Adds Episode 2 (Self-Propagating Loop):**
   - Cousin Sarah watches Grandad's memoir on YouTube, clicks the footer link, and enters/confirms `ANDERSON-4821` on the white-label intake portal.
   - The PM produces Aunt Linda's memoir inside the **exact same SceneFlow Series**—inheriting Grandad's age-locked Cast sheet, the 1962 family home Location, heirloom Props, and Series Intro/Outro Bumpers.
   - Once Cousin Sarah approves the finished film, **John (Family Steward)** receives a 1-click *"Approve & Publish Aunt Linda's Chapter"* link (or, if John enabled Steward-Authorized PM Publish, the PM publishes directly into the bound Family YouTube channel + `Aunts & Uncles` playlist), automatically firing localized **Episode Premiere Alerts** to every subscribed relative.

---

## 3. Publishing Ownership & Handoff Architecture ("Who Publishes?")

Today, `youtubeClient.ts` stores OAuth tokens per logged-in SceneFlow `userId` (`UserIntegration`). That works for solo creators but breaks for white-label studios delivering into a client's YouTube channel. SceneFlow resolves this with **three clean publishing ownership modes** backed by a series-scoped channel binding (`series_channel_bindings`):

| Mode | Who Authorizes OAuth? | Who Clicks "Publish"? | Primary Use Case |
|---|---|---|---|
| **1. Creator Direct** *(Existing)* | Logged-in SceneFlow Creator / PM (`UserIntegration`) | Creator / PM in Series Studio | Self-serve creators, indie series, and studios publishing to their *own* channel. |
| **2. Client Self-Publish Handoff** *(Default for White-Label Families)* | **Family Steward** via 1-tap Google OAuth on white-label `/deliver/[handoffToken]` (**zero SceneFlow login required**) | **Family Steward** clicks *"Approve & Publish to YouTube"* | White-label video memoir studios & client agencies. Zero password sharing; 100% client ownership of the YouTube channel. |
| **3. Steward-Authorized PM Publish** *(Optional Concierge Toggle)* | **Family Steward** authorizes once on `/deliver/[handoffToken]` and enables *"Allow studio to publish approved chapters"* (revocable anytime) | **PM** clicks Publish after client sign-off (or Steward approves each new relative's chapter in 1 click) | Multi-branch family expansion (Step 4) where subsequent relatives do not hold the Steward's Google login, or concierge elderly clients. |

### Google OAuth Verification & Staged Rollout Bridge
Because `youtube.upload` and `youtube.force-ssl` are sensitive Google OAuth scopes, letting external end-user clients complete Google OAuth requires **Google OAuth App Verification** (privacy policy, verified domain, screencast demo).
- **Immediate Bridge (Before Verification Approval):**
  1. **YouTube Brand Account Manager (White-Glove):** Family Steward adds the studio's Google email as a *Manager* on their Family Brand Account; the PM publishes via existing studio OAuth.
  2. **1-Click Delivery Pack:** `/deliver/[handoffToken]` provides direct 4K MP4 + Thumbnail download alongside 1-click Copy buttons for Title, Chaptered Description, Tags, and Series Join Code.
- **Post-Verification:** **Mode 2 (Client Self-Publish Handoff)** and **Mode 3 (Steward-Authorized PM Publish)** activate seamlessly via feature flag (`SERIES_CLIENT_OAUTH_HANDOFF_ENABLED=true`) with zero schema or UX rewrite.

---

## 4. Platform API Realities & Channel Strategy

| Channel | Technical / API Reality | SceneFlow Series Strategy |
|---|---|---|
| **YouTube** | • `youtube.force-ssl` (already in `youtubeClient.ts`) covers Playlists (`playlists.insert`, `playlistItems.insert`), `videos.update`, and Multi-Language Audio (MLA).<br>• **Critical constraint:** YouTube **only** sends native bell notifications for `Public` videos—**never** for `Unlisted` or `Private` videos. | • Support **1 Channel → N Playlists** per Series (Master + Branch/Era playlists).<br>• Default `family_legacy` to `Unlisted` and `creator_public` to `Public`/`Scheduled`.<br>• Pair YouTube publishing with **SceneFlow's Subscriber Premiere Alerts** so `Unlisted` family series reliably notify every relative. |
| **Facebook** | • Meta deprecated third-party posting to **Private Groups** and **Personal Timelines**.<br>• Graph API (`pages_manage_posts` in `facebookClient.ts`) supports **Facebook Pages** only. | • Support **Direct Page Publish** for public creators and white-label studios.<br>• Provide a **1-Click Family Group Share Pack** (auto-copied warm post copy + watch link + ready-to-upload 15–30s captioned teaser MP4) for Private Family Groups. |
| **TikTok** | • Direct posting (`tiktokClient.ts`) excels for public `9:16` series trailers.<br>• Private/family users prefer reviewing privacy before posting. | • Default TikTok to `9:16` **Promo/Trailer** units.<br>• Offer **Send to TikTok Drafts / Inbox** mode alongside Direct Post so personal/family creators can select *"Friends only"*. |
| **WhatsApp / SMS** | • Primary communication channel for multi-generational families globally (`EN`, `ES`, `PT`, `HI`, `ZH`, `AR`, `TH`). | • Generate a **1-Tap Copy Announcement Kit** per episode & language (warm short message + deep link + optional vertical/square teaser clip). |

---

## 5. Continuity Library vs. Footage Reuse Boundary (Creative & Credit-Economics Policy)

A core architectural principle of SceneFlow Series Studio is **reusing world continuity, not recycling AI-generated episode footage**:

### 5.1 What IS Shared Across a Series (High Value, Zero Credit Cannibalization)
Leveraging existing `SeriesReferenceLibraryPanel.tsx` and `ReferenceTransferDialog.tsx`:
- **Locked Multi-Age Cast Sheets** (e.g., Grandad at 25, 45, 75; recurring drama cast)
- **Shared Locations & Sets** (e.g., the 1962 Maple Street home, Grandma's kitchen, recurring story sets)
- **Heirloom / Signature Props** (e.g., leather recipe notebook, vintage watch, signature vehicles)
- **Series Visual Aesthetic Lock** (color grade, cinematography, art style)
- **Real-World Archival Source Media** (client-uploaded scanned family prints or authentic 8mm home-video source files so families never re-upload the same archive for Episode 2)

**Why this wins economically & creatively:** Every new episode tells a **fresh story** from a new perspective with freshly directed scenes—driving full recurring Vertex AI + Cloud Run compute credits while compounding visual consistency and customer lock-in.

### 5.2 What Is Explicitly NOT Built
- **No Generic Cross-Episode AI Clip / Still Recycling Bin:** Dropping previously generated AI clips into a different episode degrades visual pacing and mood while cannibalizing compute usage. When a project owner wants to edit or revise an existing episode, they simply **open the completed episode project directly** and revise it in place.

### 5.3 Two Scoped, High-Value Scene/Asset Reuse Exceptions
1. **Series Intro & Outro Bumpers (3–8s):** A Series may store one locked `introBumperUrl` and one `outroBumperUrl` (e.g., *"The Anderson Family Stories"* opening title card + closing *"Watch Next / Join the Series"* bumper), optionally auto-prepended/appended during Final Cut master stitching. Eliminates tedious re-rendering of identical logo/title cards without touching episode production credits.
2. **Opt-In "Import Existing Scene" (Flashback / Shared Milestone):** For serialized dramas (*"Previously on…"*) or shared family milestones (*e.g., the 1958 Wedding* viewed briefly from a second relative's perspective), a producer may explicitly run a one-way **Copy Scene from Series Episode** action. This copies the scene record into the new episode as an independent beat (leaving the source episode untouched) and is intentionally scoped as an occasional narrative callback—not a bulk media bin.

---

## 6. Product Modules (4 Pillars)

### Pillar 1 — Series Publishing Profile, Mode Presets & Join Code
Stored on `Series.metadata.publishing`:
- **Mode Presets:** `family_legacy` (Unlisted, `noindex`, warm non-clickbait copy, Series Join Code footer), `creator_public` (Public/Scheduled, SEO metadata, `9:16` trailers), `brand_studio` (white-label studio header, configurable SceneFlow CTA).
- **Series Join Code:** Unique human-readable code (e.g., `ANDERSON-4821`) with toggleable activation (`joinCodeEnabled`), optional usage cap, and white-label intake routing (`/intake/[studioSlug]?seriesCode=...`).

### Pillar 2 — Series-Aware AI Packaging Engine
Extends `youtubeMetadataGenerator.ts` and thumbnail routes with full Series context:
- **Cohesive Series Thumbnails:** Anchors every episode thumbnail to `series.production_bible.aesthetic` + lead `SeriesCharacter` portrait with optional `Episode 02` / `Chapter 2` typography consistency.
- **Smart Multi-Platform Descriptions:** Compiles Series + Episode header, deterministic **YouTube Chapter Timestamps** (`00:00`, `02:14`…) computed from rendered scene durations, **Playlist & Prev/Next Episode Navigation** (with 1-click backfill of prior episode descriptions via `videos.update`), **Series Join Code Footer**, and localized variants across all active languages, plus tailored `socialPostCopy` (Facebook/WhatsApp) and `tiktokCaption`.

### Pillar 3 — Series Premiere Hub & Multilingual Subscriber Channel (`/s/series/[token]`)
Upgrades `SeriesShareView.tsx` + `src/lib/series/publicShare.ts`:
- **Watch Episodes in Order:** Embeds published episodes (Screening Room stream with language switcher and/or YouTube embed) alongside existing `Overview`, `Episodes`, and `Cast` bible tabs.
- **Multilingual Subscribe Bar:** Visitors enter **Email**, **Name (optional)**, and **Preferred Language** → double opt-in via Resend (`resendClient.ts` + HMAC token pattern from `waitlistConfirm.ts`) with RFC 8058 1-click unsubscribe.
- **Creator / Steward Invite Import:** Paste up to 50 family/friend emails to send a warm opt-in invitation card (only `confirmed` recipients receive episode alerts).
- **Localized Episode Premiere Alerts:** Clicking **"Notify Subscribers"** sends localized Resend premiere emails matching each subscriber's `preferredLanguage` (episode thumbnail, optional personal note, direct watch deep-link `/s/series/[token]?ep=2&lang=es` + YouTube link) alongside the **1-Tap WhatsApp / Facebook Group Copy Kit**.

### Pillar 4 — Series Studio "Publish & Distribute" Control Room
Adds a **Publish & Distribute** tab to `/dashboard/series/[seriesId]`:
- **Series Header Strip:** Mode preset badge, connected YouTube Channel & Playlists (`All Chapters` + Branch/Era playlists), active Series Join Code + Copy Invite URL, Confirmed Subscriber count, and Premiere Hub link.
- **Episode Shipping Matrix:** Per-episode row showing Render status, Channel pills (`YouTube ✓`, `Playlists ✓`, `FB`, `TikTok`, `Premiere Hub ✓`), Client Handoff link status (`Pending Approval` → `Published by Steward`), and Subscriber Alert status, launching `PublishingPackageShipTab.tsx` pre-populated with Series context.

---

## 7. Data Model & Database Schema

### 7.1 Series Metadata Extension (`Series.metadata.publishing`)
Stored in the existing `series.metadata` JSONB column (`src/models/Series.ts`):

```ts
export type SeriesPublishingMode = 'family_legacy' | 'creator_public' | 'brand_studio'
export type SeriesPlaylistTaxonomy = 'single' | 'family_branch' | 'time_period' | 'custom'
export type SeriesPublishOwnershipMode =
  | 'creator_direct'
  | 'client_handoff'
  | 'steward_authorized_pm'

export interface SeriesPlaylistBinding {
  key: string                    // e.g. 'all_chapters', 'grandparents', '1960s_1970s'
  label: string                  // Display title on YouTube & UI
  category: 'master' | 'branch' | 'era' | 'custom'
  youtubePlaylistId?: string
  youtubePlaylistUrl?: string
  privacyStatus: 'unlisted' | 'private' | 'public'
}

export interface SeriesPublishingConfig {
  mode: SeriesPublishingMode
  ownershipMode: SeriesPublishOwnershipMode
  premierePageEnabled: boolean
  searchEngineNoIndex: boolean
  accessPasscodeHash?: string
  showUpcomingEpisodes: boolean
  allowPublicSubscriptions: boolean
  defaultLanguages: string[]
  dedicationFooter?: string
  /** White-label viral expansion code embedded in episode descriptions */
  joinCode?: {
    code: string                 // e.g. 'ANDERSON-4821'
    enabled: boolean
    studioIntakeSlug?: string    // Routes to /intake/[studioIntakeSlug]?seriesCode=...
    customCtaText?: string
  }
  /** Optional shared Series Intro/Outro bumpers (3–8s) */
  bumpers?: {
    introVideoUrl?: string
    introDurationSec?: number
    outroVideoUrl?: string
    outroDurationSec?: number
    autoApplyOnRender?: boolean
  }
  /** Shared real-world archival source media (scanned photos, home-movie source clips) */
  archivalAssets?: Array<{
    id: string
    label: string
    mediaType: 'photo' | 'video' | 'audio'
    url: string
    era?: string
    uploadedAt: string
  }>
  branding?: {
    studioName?: string
    logoUrl?: string
    accentColor?: string
    hideSceneFlowBadge?: boolean
  }
  youtube?: {
    taxonomy: SeriesPlaylistTaxonomy
    defaultPrivacy: 'unlisted' | 'private' | 'public'
    categoryId?: string
    playlists: SeriesPlaylistBinding[]
    autoBackfillEpisodeLinks: boolean
  }
  facebook?: {
    defaultPageId?: string
    defaultPageName?: string
  }
  tiktok?: {
    defaultMode: 'direct_post' | 'draft_inbox'
  }
  /** Per-episode publication ledger keyed by episodeBlueprint.id */
  episodes: Record<string, SeriesEpisodePublicationRecord>
}

export interface SeriesEpisodePublicationRecord {
  episodeId: string
  episodeNumber: number
  projectId?: string
  publishedToPremierePage: boolean
  publishedAt?: string
  thumbnailUrl?: string
  /** Keys from SeriesPublishingConfig.youtube.playlists assigned to this episode */
  assignedPlaylistKeys?: string[]
  chapters?: Array<{ startSec: number; label: string }>
  watchUrlsByLanguage?: Record<string, string>
  metadataByLanguage?: Record<
    string,
    {
      title: string
      youtubeDescription: string
      socialPostCopy: string
      tiktokCaption: string
      tags: string[]
    }
  >
  youtube?: {
    videoId: string
    videoUrl: string
    privacyStatus: 'unlisted' | 'private' | 'public'
    playlistItemIds?: Record<string, string> // playlistKey -> YouTube playlistItemId
    publishedBy: 'creator' | 'steward_handoff' | 'pm_delegated'
    publishedAt: string
    languagesSynced?: string[]
  }
  facebook?: {
    videoId: string
    postUrl?: string
    pageId: string
    publishedAt: string
  }
  tiktok?: {
    publishId: string
    mode: 'direct_post' | 'draft_inbox'
    publishedAt: string
  }
  lastNotificationDispatchId?: string
  lastNotifiedAt?: string
  lastNotifiedCount?: number
}
```

### 7.2 New PostgreSQL Tables (Sequelize Models + Migrations)

#### 1. `series_channel_bindings` (`src/models/SeriesChannelBinding.ts`)
Decouples client-authorized YouTube channels from the PM's personal `UserIntegration`:

```sql
CREATE TABLE IF NOT EXISTS series_channel_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  provider VARCHAR(32) NOT NULL DEFAULT 'youtube',       -- 'youtube' | 'facebook' | 'tiktok'
  owner_type VARCHAR(32) NOT NULL DEFAULT 'steward',     -- 'steward' | 'creator'
  steward_name VARCHAR(120),
  steward_email VARCHAR(320),
  external_channel_id VARCHAR(128) NOT NULL,
  external_channel_title VARCHAR(255) NOT NULL,
  external_channel_url VARCHAR(512),
  allow_pm_publish BOOLEAN NOT NULL DEFAULT FALSE,       -- Enables Mode 3 (Steward-Authorized PM Publish)
  encrypted_credentials TEXT NOT NULL,                   -- Encrypted via EncryptionService
  scopes TEXT,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_series_channel_provider UNIQUE (series_id, provider)
);
```

#### 2. `series_publish_handoffs` (`src/models/SeriesPublishHandoff.ts`)
Powers the zero-login white-label `/deliver/[handoffToken]` approval & 1-click publish flow:

```sql
CREATE TABLE IF NOT EXISTS series_publish_handoffs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  episode_id VARCHAR(128) NOT NULL,
  episode_number INTEGER NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,               -- SHA-256 of opaque handoff token
  recipient_role VARCHAR(32) NOT NULL DEFAULT 'steward', -- 'steward' | 'contributor'
  recipient_name VARCHAR(120),
  recipient_email VARCHAR(320),
  allowed_actions JSONB NOT NULL DEFAULT '["preview","approve","connect_youtube","publish_youtube"]'::jsonb,
  status VARCHAR(32) NOT NULL DEFAULT 'active',          -- 'active' | 'approved' | 'published' | 'revoked' | 'expired'
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_series_handoffs_series_episode
  ON series_publish_handoffs (series_id, episode_id, status);
```

#### 3. `series_subscribers` (`src/models/SeriesSubscriber.ts`)
Tracks double-opt-in channel subscribers per series:

```sql
CREATE TABLE IF NOT EXISTS series_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  email VARCHAR(320) NOT NULL,
  email_normalized VARCHAR(320) NOT NULL,
  display_name VARCHAR(120),
  preferred_language VARCHAR(16) NOT NULL DEFAULT 'en',
  source VARCHAR(32) NOT NULL DEFAULT 'premiere_page',   -- 'premiere_page' | 'creator_invite'
  status VARCHAR(24) NOT NULL DEFAULT 'pending',         -- 'pending' | 'confirmed' | 'unsubscribed'
  invited_by_user_id UUID,
  last_confirm_sent_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  unsubscribed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_series_subscriber_email UNIQUE (series_id, email_normalized)
);

CREATE INDEX idx_series_subscribers_series_status
  ON series_subscribers (series_id, status);
```

#### 4. `series_notification_dispatches` (`src/models/SeriesNotificationDispatch.ts`)
Auditability, idempotency, and per-language delivery tracking:

```sql
CREATE TABLE IF NOT EXISTS series_notification_dispatches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id UUID NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  episode_id VARCHAR(128) NOT NULL,
  episode_number INTEGER NOT NULL,
  triggered_by_user_id UUID,                             -- Null if triggered by Steward via handoff token
  personal_note TEXT,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  languages_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'queued',          -- 'queued' | 'sending' | 'completed' | 'partial_failure'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_series_dispatches_series_episode
  ON series_notification_dispatches (series_id, episode_id, created_at DESC);
```

---

## 8. Engineering Architecture & API Specification

### 8.1 Core Library Extensions

1. **`src/lib/publish/youtubeClient.ts`** *(Extend)*
   - Refactor token resolution to accept either `{ userId }` (`UserIntegration`) **or** `{ seriesChannelBindingId }` (`SeriesChannelBinding`), allowing server-side uploads directly into a client-authorized Family Brand Account.
   - Add `createYouTubePlaylist(auth, { title, description, privacyStatus })`, `addVideoToYouTubePlaylist(auth, { playlistId, videoId, position? })`, and `updateYouTubeVideoSnippet(auth, { videoId, title, description, tags, categoryId })`.
2. **`src/lib/publish/youtubeMetadataGenerator.ts`** *(Extend)*
   - Add `seriesContext` (`seriesTitle`, `episodeNumber`, `totalEpisodes`, `publishingMode`, `playlists[]`, `previousEpisode`, `nextEpisode`, `chapters[]`, `joinCode`, `studioJoinUrl`, `dedicationFooter`).
   - Add deterministic `formatYouTubeChapters(chapters)` (enforces `00:00` start, >= 3 chapters, >= 10s spacing).
   - Output `youtubeDescription`, `socialPostCopy`, and `tiktokCaption` in one Gemini pass + Vertex AI localization.
3. **`src/lib/series/seriesSubscribers.ts`** *(New — Mirrors `src/lib/email/waitlistConfirm.ts`)*
   - HMAC-SHA256 signed confirm (`48h` TTL) and permanent unsubscribe tokens scoped to `(seriesId, emailNormalized)`.
   - Localized Resend email builders (`sendSeriesSubscriptionConfirmEmail`, `sendSeriesEpisodePremiereEmail`) with RFC 8058 `List-Unsubscribe` headers and chunked dispatch via `waitUntil`.
4. **`src/lib/series/publicShare.ts`** *(Extend)*
   - Extend `PublicSeriesEpisode` with safe public playback metadata (`published`, `thumbnailUrl`, `watchUrlsByLanguage`, `youtubeVideoId`, `chapters`, `publishedAt`) while strictly stripping internal `projectId`, `voiceId`, and OAuth metadata.

### 8.2 API Routes

#### Authenticated Creator / PM Routes
| Method & Path | Purpose |
|---|---|
| `GET / PATCH /api/series/[seriesId]/publishing` | Manage `Series.metadata.publishing` (mode preset, multi-playlist config, Series Join Code, intro/outro bumpers, archival assets). |
| `POST /api/series/[seriesId]/publishing/youtube-playlists` | Provision or sync the Series' YouTube Playlists (Master + Branch/Era) on the bound channel. |
| `POST /api/series/[seriesId]/publishing/generate-package` | Generate cohesive thumbnail prompt/asset, deterministic chapters, and localized multi-platform copy (including Series Join Code footer). |
| `POST /api/series/[seriesId]/publishing/backfill-links` | Update previously published YouTube descriptions with newly released "Next Episode" links. |
| `POST /api/series/[seriesId]/publishing/handoff` | Mint a time-limited white-label `/deliver/[handoffToken]` approval & publish link for the Family Steward or contributor. |
| `POST /api/series/[seriesId]/episodes/[episodeId]/import-scene` | One-way opt-in copy of a specific pre-existing scene (flashback / shared milestone) from another episode in the same Series. |
| `GET / POST / DELETE /api/series/[seriesId]/subscribers` | View subscriber counts/roster, send capped opt-in invite batches, or remove subscribers. |
| `POST /api/series/[seriesId]/notifications/send` | Dispatch localized Episode Premiere Alerts (`SeriesNotificationDispatch` idempotency guard). |

#### Public Premiere, Delivery Handoff & Join-Code Routes
| Method & Path | Purpose |
|---|---|
| `GET /api/series/join/[code]` | Resolves an active Series Join Code (`ANDERSON-4821`) into safe white-label intake metadata (`seriesTitle`, `studioName`, `studioIntakeSlug`) for pre-bound Client Intake orders. |
| `GET /api/deliver/[handoffToken]` | Returns safe white-label preview media, pre-packaged metadata, playlist options, and connected channel status for `/deliver/[handoffToken]`. |
| `POST /api/deliver/[handoffToken]/youtube/auth` | Initiates Google OAuth scoped to `series_channel_bindings` (no SceneFlow account login required). |
| `POST /api/deliver/[handoffToken]/publish` | Executes server-side GCS → YouTube upload, assigns selected playlists, optionally revokes/persists `allow_pm_publish`, and triggers Episode Premiere Alerts. |
| `POST /api/series/share/[token]/subscribe` | Public double-opt-in subscription endpoint on `/s/series/[token]`. |
| `GET /notify/series/confirm` & `GET / POST /notify/series/unsubscribe` | Token-verified confirmation and RFC 8058 one-click unsubscribe handlers. |

---

## 9. Privacy, Security & Deliverability Guardrails

1. **Strict Channel Isolation:** Client OAuth tokens in `series_channel_bindings` are encrypted with `EncryptionService`, scoped strictly to a single `seriesId`, never readable by the client UI, and revocable in one click by the Family Steward (or automatically via Google Account permissions).
2. **Zero PII Leakage:** `buildPublicSeriesShare()`, `/api/deliver/[handoffToken]`, and `/api/series/join/[code]` use strict allowlist DTOs—never exposing subscriber emails, internal project IDs, or OAuth credentials.
3. **Private-by-Default for Family Legacy Mode:** `family_legacy` enforces `youtube.defaultPrivacy = 'unlisted'`, `<meta name="robots" content="noindex, nofollow" />`, and optional Family Passcode protection on `/s/series/[token]`.
4. **Email Deliverability Protection:** Mandatory double opt-in for all self-subscriptions and steward-invited relatives, daily per-series invite rate caps, per-episode dispatch cooldowns, and RFC 8058 `List-Unsubscribe` headers on every Resend email.
5. **White-Label & Entity Firewall Compliance:** Premiere and delivery emails display the **Series Title** and optional **White-Label Studio Name** cleanly, keeping `SceneFlow Studio, LLC` strictly positioned as the underlying self-serve SaaS platform.

---

## 10. Phased Implementation Roadmap & Verification

### Phase 1 — Multi-Playlist Packaging, Join Codes & Continuity Bumpers *(~1–1.5 weeks)*
- Add `SeriesPublishingConfig` / `SeriesEpisodePublicationRecord` types (`src/types/seriesPublishing.ts`).
- Extend `youtubeClient.ts` with multi-playlist APIs (`createYouTubePlaylist`, `addVideoToYouTubePlaylist`, `updateYouTubeVideoSnippet`) and multi-auth resolution (`userId` vs `seriesChannelBindingId`).
- Extend `youtubeMetadataGenerator.ts` with `seriesContext`, `formatYouTubeChapters()`, Series Join Code footer injection, and platform copy variants.
- Add Series Join Code resolver (`/api/series/join/[code]`) wired into Client Intake (`/intake/[token]`) plus optional Series Intro/Outro bumper attachment in Final Cut.
- **Verification (`npm run test`):** Unit tests for chapter formatting, multi-playlist assignment, Join Code validation, and `family_legacy` vs `creator_public` metadata presets.

### Phase 2 — Series Premiere Hub & Multilingual Subscriber Alerts *(~1.5 weeks)*
- Add Sequelize models + migration for `series_subscribers` and `series_notification_dispatches`.
- Implement `src/lib/series/seriesSubscribers.ts`, `/api/series/share/[token]/subscribe`, `/notify/series/confirm`, and `/notify/series/unsubscribe`.
- Upgrade `SeriesShareView.tsx` (`/s/series/[token]`) with published episode playback, language switcher, and **"Follow for New Episodes"** opt-in bar + 1-Tap WhatsApp/Facebook Group Copy Kit.
- **Verification (`npm run test`):** Unit tests for HMAC token expiry/tampering, double-opt-in transitions, `buildPublicSeriesShare` PII allowlist, and localized Resend payload generation.

### Phase 3 — Client Publish Handoff (`/deliver/[handoffToken]`) & Series Distribution Control Room *(~1.5 weeks)*
- Add Sequelize models + migration for `series_channel_bindings` and `series_publish_handoffs`.
- Build white-label `/deliver/[handoffToken]` page (preview, Brand Account setup helper, 1-tap YouTube OAuth behind `SERIES_CLIENT_OAUTH_HANDOFF_ENABLED`, multi-playlist picker, 1-click Publish + Download/Copy Pack fallback).
- Add the **Publish & Distribute** tab to `/dashboard/series/[seriesId]` (episode shipping matrix, handoff link generator, subscriber roster/inviter, opt-in **Import Existing Scene** callback tool, and TikTok Draft/Inbox toggle).
- **Verification:** End-to-end Vercel Preview walkthrough on a 2-episode multilingual test series (YouTube Brand Account multi-playlist publish + Series Join Code intake flow + Resend localized premiere alerts).

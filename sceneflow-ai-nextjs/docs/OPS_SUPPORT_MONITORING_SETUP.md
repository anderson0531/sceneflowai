# SceneFlow Ops & Support Monitoring Setup Runbook

> **Goal:** Continuously monitor `support@sceneflowai.studio` (Inbox + VIP Spam rescue), real-time Vercel production runtime logs, and internal `provider_api_runs` / support ticket SLAs — immediately escalating **P0/P1** issues and emailing a **Daily Digest** of P2/minor items to **`brian@sceneflowai.studio`**.

---

## Architecture Summary

| Signal Channel | Mechanism | Frequency | Escalation Policy |
| :--- | :--- | :--- | :--- |
| **`support@sceneflowai.studio` Mailbox** | Gmail API (`gmail.readonly`) via `GET /api/cron/ops-monitor` | Every 15 min (`*/15 * * * *`) | **VIP domains** (`google.com`, `whop.com`, `vercel.com`, `nvidia.com`, `elevenlabs.io`, `irs.gov`, `mercury.com`, `relayfi.com`, etc.) → **Immediate P0/P1** (even if Gmail placed them in Spam!). Legal/outage/billing/login → **Immediate P0/P1**. Routine human inquiries → **P2 Daily Digest**. Marketing/cold spam → filtered. |
| **Vercel Production Runtime Logs** | Real-time Vercel Log Drain → `POST /api/webhooks/vercel-log-drain` (HMAC-SHA1 verified) | Real-time | Critical paths (`/api/webhooks/whop`, `/api/auth/`, `/api/billing/`, `/api/credits/`, `/api/cron/credit-audit`) or infra signatures (Cloud SQL unreachable, Vertex auth/billing failure, OOM, `FUNCTION_INVOCATION_TIMEOUT`) → **Immediate P0**. Regular API `5xx` → **Immediate P1 once spiking (`>= 3` occurrences)**, otherwise **P2 Daily Digest**. Bot 4xx scans ignored. |
| **Internal DB & Ticket SLA** | Postgres `provider_api_runs` + Private Blob support reports via `GET /api/cron/ops-monitor` | Every 15 min | Vertex/Veo/ElevenLabs/Cloud Run failure spikes (`>= 5`/hr or `>= 50%`), `429` quota throttling spikes (`>= 5`/hr), Cloud SQL unreachable (**P0**), or open support tickets older than `4h` (**P1**). |
| **Daily Digest** | `GET /api/cron/ops-monitor-digest` | Daily at `13:00 UTC` (8 AM CT / 9 AM ET) | Sends one clean summary of open P0/P1 reminders, queued P2 support emails, non-spiking runtime warnings, and open creator tickets to `brian@sceneflowai.studio`. |

> **Outage Resilience:** Monitoring state and deduplicated incidents are persisted in **Vercel Private Blob** (`ops-monitor/`), *not* Cloud SQL—so if Cloud SQL goes down, the monitor still detects it and emails `brian@sceneflowai.studio`.

---

## 5-Minute Activation Checklist

### Step 1 — Set Core Escalation Env Vars in Vercel (Production)

In **Vercel → `sceneflow-ai-nextjs` → Settings → Environment Variables** (Production):

```bash
OPS_ESCALATION_EMAIL=brian@sceneflowai.studio
SUPPORT_ESCALATION_EMAIL=brian@sceneflowai.studio
```

*(Confirm `RESEND_API_KEY`, `CRON_SECRET`, and `BLOB_PRIVATE_READ_WRITE_TOKEN` are already set.)*

---

### Step 2 — Connect `support@sceneflowai.studio` via Gmail API

#### Option A (Recommended — 2 minutes, OAuth Refresh Token)
1. In **Google Cloud Console** (project `sceneflowai-2d3e6`), enable the **Gmail API** (`APIs & Services → Library → Gmail API`).
2. Under **APIs & Services → Credentials**, open your Google OAuth Client (`GOOGLE_OAUTH_CLIENT_ID`) and add `http://localhost:8766/oauth2callback` to **Authorized redirect URIs**.
3. Run the local helper script once and sign in as **`support@sceneflowai.studio`** when prompted:
   ```bash
   npm run support:gmail-oauth
   ```
4. Copy the printed `SUPPORT_GMAIL_REFRESH_TOKEN` into **Vercel → Environment Variables (Production)**.
   - *(Note: If your Google Cloud OAuth Consent Screen is set to "Internal" for your `sceneflowai.studio` Google Workspace org, refresh tokens do **not** expire after 7 days! Make sure Consent Screen User Type is **Internal** or Published in Production.)*

#### Option B (Enterprise Workspace — Service Account Domain-Wide Delegation)
1. In **Google Workspace Admin Console → Security → Access and data control → API controls → Domain-wide Delegation**, add your GCP service account Client ID with scope:
   ```text
   https://www.googleapis.com/auth/gmail.readonly
   ```
2. Add these Vercel env vars (Production):
   ```bash
   SUPPORT_GMAIL_USE_DWD=true
   SUPPORT_GMAIL_IMPERSONATE_EMAIL=support@sceneflowai.studio
   ```

#### Bonus 1-Minute Belt-and-Suspenders Safeguard (Google Workspace Routing)
In **Google Workspace Admin Console → Apps → Google Workspace → Gmail → Routing**, add a simple routing rule so any inbound email to `support@sceneflowai.studio` from `@google.com`, `@whop.com`, `@vercel.com`, `@nvidia.com`, or `@elevenlabs.io` also adds `brian@sceneflowai.studio` as a recipient. That gives you zero-latency Workspace-level backup alongside AI triage.

---

### Step 3 — Connect Real-Time Vercel Log Drain

1. Generate a random 32-byte secret locally:
   ```bash
   openssl rand -hex 32
   ```
2. In **Vercel → Project Settings → Drains** (or Team Settings → Drains → Add Drain):
   - **Sources:** Select **Runtime Logs** (and optionally **Edge Logs**)
   - **Environments:** **Production**
   - **Delivery Format:** **JSON** or **NDJSON** (both supported)
   - **Endpoint URL:** `https://sceneflowai.studio/api/webhooks/vercel-log-drain`
   - **Custom Secret:** paste the hex secret from step 1
   - Copy the **`x-vercel-verify`** verification code shown in Vercel's Drain UI.
3. Add both env vars to **Vercel → Environment Variables (Production)** and redeploy (merge PR to `main`):
   ```bash
   VERCEL_LOG_DRAIN_SECRET=<your_hex_secret>
   VERCEL_LOG_DRAIN_VERIFY_CODE=<vercel_verify_code>
   ```
4. Click **Verify** / **Create Drain** in Vercel Dashboard.

---

### Step 4 — Verify Everything in 30 Seconds from Admin Panel

1. Open **`https://sceneflowai.studio/dashboard/settings/admin`**.
2. Locate the **Support Email & Runtime Ops Monitor** card:
   - Confirm green status pills for **Gmail**, **Log Drain**, **Resend**, **AI Triage**, and **State Store**.
   - Click **Test Alert** → verify `[SceneFlow Ops Test]` arrives in `brian@sceneflowai.studio`.
   - Click **Scan Now** → runs an immediate scan of `support@sceneflowai.studio` (Inbox + VIP Spam) and internal DB health.
   - Click **Send Digest** → previews your Daily Digest email right away.

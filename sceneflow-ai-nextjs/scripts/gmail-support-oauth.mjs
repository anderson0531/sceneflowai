#!/usr/bin/env node
/**
 * One-time helper to obtain SUPPORT_GMAIL_REFRESH_TOKEN (gmail.readonly)
 * for monitoring support@sceneflowai.studio via SceneFlow Ops Monitor.
 *
 * Prerequisites:
 *   1. Enable the Gmail API in Google Cloud Console (project sceneflowai-2d3e6).
 *   2. Add http://localhost:8766/oauth2callback to your Google OAuth Client's
 *      Authorized Redirect URIs (or use an existing Desktop/Web client).
 *   3. Sign in as support@sceneflowai.studio when prompted by Google OAuth.
 *
 * Usage:
 *   npm run support:gmail-oauth
 *   node scripts/gmail-support-oauth.mjs --print-url
 *   node scripts/gmail-support-oauth.mjs --code "AUTH_CODE"
 *   node scripts/gmail-support-oauth.mjs --redirect-url "http://localhost:8766/oauth2callback?code=..."
 */

import http from 'http'
import { URL } from 'url'
import { config } from 'dotenv'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

config({ path: join(ROOT, '.env.local') })
config({ path: join(ROOT, '.env.vercel.local') })

const PORT = 8766
const REDIRECT_URI = `http://localhost:${PORT}/oauth2callback`
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'].join(' ')
const LOGIN_HINT =
  process.env.SUPPORT_GMAIL_USER_EMAIL || 'support@sceneflowai.studio'

async function exchangeCode(code, clientId, clientSecret) {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code',
  })

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!res.ok) {
    throw new Error(`Token exchange failed: ${res.status} ${await res.text()}`)
  }

  return res.json()
}

function printTokens(tokens) {
  console.log('\n=== Support Gmail OAuth Tokens ===')
  console.log('access_token:', tokens.access_token ? '(received)' : '(missing)')
  console.log('\nAdd these environment variables to Vercel (Production):\n')
  console.log(`SUPPORT_GMAIL_REFRESH_TOKEN=${tokens.refresh_token || ''}`)
  console.log(`OPS_ESCALATION_EMAIL=brian@sceneflowai.studio`)
  console.log(`SUPPORT_ESCALATION_EMAIL=brian@sceneflowai.studio`)
  if (!tokens.refresh_token) {
    console.warn(
      '\nNo refresh_token returned. Revoke prior access at https://myaccount.google.com/permissions and retry.'
    )
  }
}

function buildAuthUrl(clientId) {
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('scope', SCOPES)
  authUrl.searchParams.set('access_type', 'offline')
  authUrl.searchParams.set('prompt', 'consent')
  authUrl.searchParams.set('login_hint', LOGIN_HINT)
  return authUrl
}

function parseArgs(argv) {
  let printUrl = false
  let code = null
  let redirectUrl = null

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--print-url') printUrl = true
    else if (arg === '--code' && argv[i + 1]) code = argv[++i]
    else if (arg === '--redirect-url' && argv[i + 1]) redirectUrl = argv[++i]
  }

  return { printUrl, code, redirectUrl }
}

function extractCode({ code, redirectUrl }) {
  if (code) return code
  if (!redirectUrl) return null
  const url = new URL(redirectUrl)
  return url.searchParams.get('code')
}

async function main() {
  const { printUrl, code, redirectUrl } = parseArgs(process.argv.slice(2))
  const clientId =
    process.env.SUPPORT_GMAIL_CLIENT_ID ||
    process.env.GOOGLE_OAUTH_CLIENT_ID ||
    process.env.GOOGLE_CLIENT_ID
  const clientSecret =
    process.env.SUPPORT_GMAIL_CLIENT_SECRET ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
    process.env.GOOGLE_CLIENT_SECRET

  if (!clientId || !clientSecret) {
    console.error(
      'Set SUPPORT_GMAIL_CLIENT_ID / GOOGLE_OAUTH_CLIENT_ID and SUPPORT_GMAIL_CLIENT_SECRET / GOOGLE_OAUTH_CLIENT_SECRET first.'
    )
    process.exit(1)
  }

  const authCode = extractCode({ code, redirectUrl })
  if (authCode) {
    const tokens = await exchangeCode(authCode, clientId, clientSecret)
    printTokens(tokens)
    return
  }

  const authUrl = buildAuthUrl(clientId)
  console.log('\nOpen this URL while signed into', LOGIN_HINT, ':\n')
  console.log(authUrl.toString())
  console.log('')

  if (printUrl) {
    console.log(
      'After approving, copy the redirected URL and run:\n  node scripts/gmail-support-oauth.mjs --redirect-url "<PASTE_URL>"'
    )
    return
  }

  await new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`)
        if (reqUrl.pathname !== '/oauth2callback') {
          res.writeHead(404)
          res.end('Not found')
          return
        }
        const receivedCode = reqUrl.searchParams.get('code')
        const errorParam = reqUrl.searchParams.get('error')
        if (errorParam || !receivedCode) {
          res.writeHead(400, { 'Content-Type': 'text/plain' })
          res.end(`OAuth error: ${errorParam || 'missing code'}`)
          server.close()
          reject(new Error(errorParam || 'Missing OAuth authorization code'))
          return
        }

        const tokens = await exchangeCode(receivedCode, clientId, clientSecret)
        printTokens(tokens)
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.end('Success! You can close this tab and copy SUPPORT_GMAIL_REFRESH_TOKEN from your terminal.')
        server.close()
        resolve()
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end(`Error: ${err instanceof Error ? err.message : String(err)}`)
        server.close()
        reject(err)
      }
    })

    server.listen(PORT, () => {
      console.log(`Waiting for Google OAuth callback on ${REDIRECT_URI} ...`)
    })
  })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

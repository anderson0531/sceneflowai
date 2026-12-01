import { describe, expect, it } from 'vitest'
import {
  buildFamilyShareAnnouncement,
  buildSeriesConfirmationEmail,
  buildSeriesConfirmUrl,
  buildSeriesEpisodePremiereEmail,
  buildSeriesUnsubscribeUrls,
  isValidSubscriberEmail,
  normalizeSubscriberEmail,
  normalizeSubscriberLanguage,
  verifySeriesConfirmToken,
  verifySeriesUnsubscribeToken,
} from '@/lib/series/seriesSubscribers'
import { buildPublicSeriesShare } from '@/lib/series/publicShare'
import { createDefaultSeriesPublishingConfig } from '@/lib/series/seriesPublishing'

describe('Phase 2 — Series Premiere Hub & Multilingual Subscriber Alerts', () => {
  it('validates and normalizes subscriber emails and language codes', () => {
    expect(normalizeSubscriberEmail('  Aunt.Maria@Example.COM  ')).toBe('aunt.maria@example.com')
    expect(isValidSubscriberEmail('aunt.maria@example.com')).toBe(true)
    expect(isValidSubscriberEmail('not-an-email')).toBe(false)
    expect(isValidSubscriberEmail('')).toBe(false)

    expect(normalizeSubscriberLanguage('es-MX')).toBe('es')
    expect(normalizeSubscriberLanguage('ZH_CN')).toBe('zh')
    expect(normalizeSubscriberLanguage('')).toBe('en')
    expect(normalizeSubscriberLanguage('invalid!123')).toBe('en')
  })

  it('signs and verifies series-scoped HMAC confirm & unsubscribe tokens with expiry and isolation', () => {
    const now = 1_700_000_000_000
    const { url, exp, token } = buildSeriesConfirmUrl('series-1', 'Tia@Family.org', {
      appOrigin: 'https://sceneflowai.studio',
      now,
    })

    expect(url).toContain('/notify/series/confirm?')
    expect(verifySeriesConfirmToken('series-1', 'tia@family.org', token, exp, now + 1000)).toEqual({
      ok: true,
    })
    // Cross-series replay rejected
    expect(verifySeriesConfirmToken('series-2', 'tia@family.org', token, exp, now + 1000)).toEqual({
      ok: false,
      reason: 'invalid',
    })
    // Tampered token rejected
    expect(
      verifySeriesConfirmToken('series-1', 'tia@family.org', `${token.slice(0, -2)}00`, exp, now + 1000)
    ).toEqual({
      ok: false,
      reason: 'invalid',
    })
    // Expired token rejected
    expect(verifySeriesConfirmToken('series-1', 'tia@family.org', token, exp, exp + 1)).toEqual({
      ok: false,
      reason: 'expired',
    })

    const unsub = buildSeriesUnsubscribeUrls('series-1', 'Tia@Family.org', 'https://sceneflowai.studio')
    expect(unsub.pageUrl).toContain('/notify/series/unsubscribe?')
    expect(unsub.apiUrl).toContain('/api/series/notifications/unsubscribe?')
    expect(verifySeriesUnsubscribeToken('series-1', 'tia@family.org', unsub.token)).toBe(true)
    expect(verifySeriesUnsubscribeToken('series-2', 'tia@family.org', unsub.token)).toBe(false)
  })

  it('renders localized confirmation & episode premiere emails with RFC 8058 headers, RTL support, and XSS escaping', () => {
    const confirmEs = buildSeriesConfirmationEmail({
      seriesId: 'ser-1',
      seriesTitle: 'Historias de la Familia',
      email: 'maria@example.com',
      preferredLanguage: 'es',
      source: 'creator_invite',
      inviterName: 'Carlos',
      branding: { studioName: 'LifeFocus Stories', hideSceneFlowBadge: true },
      appOrigin: 'https://stories.lifefocus.com',
    })

    expect(confirmEs.subject).toContain('Confirma alertas')
    expect(confirmEs.html).toContain('LifeFocus Stories')
    expect(confirmEs.html).toContain('Carlos te invitó')
    expect(confirmEs.html).not.toContain('SceneFlow AI')
    expect(confirmEs.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(confirmEs.headers['List-Unsubscribe']).toContain('/api/series/notifications/unsubscribe?')

    const premiereAr = buildSeriesEpisodePremiereEmail({
      seriesId: 'ser-1',
      seriesTitle: 'Family Chronicles',
      episodeNumber: 2,
      episodeTitle: 'Grandma <script>alert(1)</script> Kitchen',
      episodeSummary: 'Warm stories from 1968.',
      thumbnailUrl: 'https://cdn.example.com/thumb-ep2.jpg',
      watchUrl: 'https://stories.lifefocus.com/s/series/tok?ep=2&lang=ar',
      youtubeUrl: 'https://www.youtube.com/watch?v=yt-2',
      personalNote: 'Love you all <3',
      joinCode: 'ANDERSON-4821',
      joinUrl: 'https://stories.lifefocus.com/join/ANDERSON-4821',
      recipientEmail: 'uncle@example.com',
      recipientName: 'Sami',
      preferredLanguage: 'ar',
      appOrigin: 'https://stories.lifefocus.com',
    })

    expect(premiereAr.html).toContain('dir="rtl"')
    expect(premiereAr.html).toContain('lang="ar"')
    expect(premiereAr.html).not.toContain('<script>')
    expect(premiereAr.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(premiereAr.html).toContain('https://cdn.example.com/thumb-ep2.jpg')
    expect(premiereAr.html).toContain('ANDERSON-4821')
    expect(premiereAr.text).toContain('https://www.youtube.com/watch?v=yt-2')
  })

  it('enriches buildPublicSeriesShare with published media while strictly stripping internal/unsafe fields', () => {
    const publishing = createDefaultSeriesPublishingConfig('Anderson Family', 'family_legacy')
    publishing.accessPasscodeHash = 'secret-hash-must-never-leak'
    publishing.branding = { studioName: 'LifeFocus Stories', accentColor: '#0ea5e9' }
    publishing.joinCode = {
      code: 'ANDERSON-4821',
      enabled: true,
      studioIntakeToken: 'lf-intake',
    }
    publishing.episodes['ep-1'] = {
      episodeId: 'ep-1',
      episodeNumber: 1,
      projectId: 'internal-project-uuid-secret',
      publishedToPremierePage: true,
      thumbnailUrl: 'https://cdn.example.com/ep1.jpg',
      watchUrlsByLanguage: {
        en: 'https://cdn.example.com/ep1-en.mp4',
        es: 'javascript:alert(1)', // must be rejected by safeHttpUrl
      },
      chapters: [
        { startSec: 0, label: 'Intro' },
        { startSec: 30, label: 'The Harbor' },
      ],
      youtube: {
        videoId: 'yt-ep1',
        videoUrl: 'https://www.youtube.com/watch?v=yt-ep1',
        privacyStatus: 'unlisted',
        publishedBy: 'creator',
        publishedAt: '2026-12-01T00:00:00Z',
      },
    }

    const share = buildPublicSeriesShare({
      title: 'Anderson Family',
      bible: { synopsis: 'Three generations of stories.' },
      episodes: [
        {
          id: 'ep-1',
          episodeNumber: 1,
          title: "Grandad's Story",
          projectId: 'internal-project-uuid-secret',
          beats: [],
        },
      ],
      metadata: { publishing },
      appOrigin: 'https://stories.lifefocus.com',
    })

    expect(share.episodes[0].published).toBe(true)
    expect(share.episodes[0].youtubeVideoId).toBe('yt-ep1')
    expect(share.episodes[0].watchUrlsByLanguage).toEqual({
      en: 'https://cdn.example.com/ep1-en.mp4',
    })
    expect(share.publishing?.joinCode).toBe('ANDERSON-4821')
    expect(share.publishing?.joinUrl).toBe(
      'https://stories.lifefocus.com/intake/lf-intake?seriesCode=ANDERSON-4821'
    )
    const serialized = JSON.stringify(share)
    expect(serialized).not.toContain('internal-project-uuid-secret')
    expect(serialized).not.toContain('secret-hash-must-never-leak')
    expect(serialized).not.toContain('javascript:')
  })

  it('formats 1-tap WhatsApp / Private Facebook Group share announcements cleanly', () => {
    const text = buildFamilyShareAnnouncement({
      seriesTitle: 'The Anderson Family Stories',
      episodeNumber: 2,
      episodeTitle: "Aunt Linda's Bakery",
      mode: 'family_legacy',
      watchUrl: 'https://stories.lifefocus.com/s/series/tok?ep=2',
      youtubeUrl: 'https://www.youtube.com/watch?v=yt-2',
      joinCode: 'ANDERSON-4821',
      joinUrl: 'https://stories.lifefocus.com/join/ANDERSON-4821',
      personalNote: 'Grab tissues before watching!',
    })

    expect(text).toContain('New chapter in The Anderson Family Stories')
    expect(text).toContain('Grab tissues before watching!')
    expect(text).toContain('https://www.youtube.com/watch?v=yt-2')
    expect(text).toContain('Series Code: ANDERSON-4821')
    expect(text).not.toContain('Hype button')

    // creator_public mode with includeYouTubeHypeCta injects the 7-day YouTube Hype callout
    const creatorEmail = buildSeriesEpisodePremiereEmail({
      seriesId: 'ser-scifi',
      seriesTitle: 'THE ALTERED',
      episodeNumber: 1,
      episodeTitle: "NO ONE'S COMING (Full Movie)",
      episodeSummary: 'A 45-minute sci-fi thriller.',
      watchUrl: 'https://sceneflowai.studio/s/series/tok?ep=1',
      youtubeUrl: 'https://www.youtube.com/watch?v=yt-scifi-1',
      includeYouTubeHypeCta: true,
      recipientEmail: 'fan@example.com',
      preferredLanguage: 'en',
    })
    expect(creatorEmail.html).toContain('YouTube Hype Leaderboard')
    expect(creatorEmail.text).toContain('free Hype button')

    const creatorShare = buildFamilyShareAnnouncement({
      seriesTitle: 'THE ALTERED',
      episodeNumber: 1,
      episodeTitle: "NO ONE'S COMING (Full Movie)",
      mode: 'creator_public',
      youtubeUrl: 'https://www.youtube.com/watch?v=yt-scifi-1',
      includeYouTubeHypeCta: true,
    })
    expect(creatorShare).toContain('Hype button on YouTube within the first 7 days')
  })
})

import crypto from 'crypto'
import { Op } from 'sequelize'
import { BRAND } from '@/config/brand'
import { LEGAL_ADDRESS, LEGAL_COMPANY_NAME, LEGAL_SUPPORT_EMAIL } from '@/config/legal/legalCopy'
import { getAuthSecret } from '@/lib/auth/secret'
import { ensureSeriesPublishingSchema } from '@/lib/database/migrateSeriesPublishing'
import { escapeHtml, listUnsubscribeHeaders } from '@/lib/email/officialEmail'
import { getAppBaseUrl, getResendFromEmail, sendEmail } from '@/lib/email/resendClient'
import { Series } from '@/models/Series'
import { SeriesSubscriber, type SeriesSubscriberSource } from '@/models/SeriesSubscriber'
import { SeriesNotificationDispatch } from '@/models/SeriesNotificationDispatch'
import {
  buildSeriesJoinUrl,
  buildSeriesPremiereHubUrl,
  getSeriesPublishingConfig,
} from '@/lib/series/seriesPublishing'
import type { SeriesPublishingBranding, SeriesPublishingMode } from '@/types/seriesPublishing'

export const SERIES_CONFIRM_TTL_MS = 48 * 60 * 60 * 1000
export const SERIES_CONFIRM_RESEND_COOLDOWN_MS = 60 * 1000
export const SERIES_DISPATCH_COOLDOWN_MS = 5 * 60 * 1000
export const SERIES_CONFIRM_PATH = '/notify/series/confirm'
export const SERIES_UNSUBSCRIBE_PATH = '/notify/series/unsubscribe'
export const SERIES_UNSUBSCRIBE_API_PATH = '/api/series/notifications/unsubscribe'

export const SUPPORTED_SUBSCRIBER_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'pt', label: 'Português' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'zh', label: '中文' },
  { code: 'ar', label: 'العربية' },
  { code: 'th', label: 'ไทย' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
] as const

export function normalizeSubscriberEmail(email: string): string {
  return (email || '').trim().toLowerCase()
}

export function isValidSubscriberEmail(email: string): boolean {
  const normalized = normalizeSubscriberEmail(email)
  if (!normalized || normalized.length > 320) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
}

export function normalizeSubscriberLanguage(lang?: string | null): string {
  const clean = (lang || 'en').trim().toLowerCase().split(/[-_]/)[0]
  return clean && /^[a-z]{2,8}$/.test(clean) ? clean : 'en'
}

function tokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function createSeriesConfirmToken(
  seriesId: string,
  email: string,
  expMs: number
): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(`series-confirm|${seriesId}|${normalizeSubscriberEmail(email)}|${expMs}`)
    .digest('hex')
}

export function verifySeriesConfirmToken(
  seriesId: string,
  email: string,
  token: string,
  expMs: number,
  now = Date.now()
): { ok: true } | { ok: false; reason: 'expired' | 'invalid' } {
  if (!Number.isFinite(expMs) || now > expMs) {
    return { ok: false, reason: 'expired' }
  }
  const expected = createSeriesConfirmToken(seriesId, email, expMs)
  if (!token || !tokensEqual(expected, token)) {
    return { ok: false, reason: 'invalid' }
  }
  return { ok: true }
}

export function createSeriesUnsubscribeToken(seriesId: string, email: string): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(`series-unsub|${seriesId}|${normalizeSubscriberEmail(email)}`)
    .digest('hex')
}

export function verifySeriesUnsubscribeToken(
  seriesId: string,
  email: string,
  token: string
): boolean {
  if (!seriesId || !email || !token) return false
  const expected = createSeriesUnsubscribeToken(seriesId, email)
  return tokensEqual(expected, token)
}

export function buildSeriesConfirmUrl(
  seriesId: string,
  email: string,
  options?: { appOrigin?: string; now?: number }
): { url: string; exp: number; token: string } {
  const normalized = normalizeSubscriberEmail(email)
  const exp = (options?.now ?? Date.now()) + SERIES_CONFIRM_TTL_MS
  const token = createSeriesConfirmToken(seriesId, normalized, exp)
  const base = (options?.appOrigin || getAppBaseUrl()).replace(/\/$/, '')
  const url = new URL(SERIES_CONFIRM_PATH, `${base}/`)
  url.searchParams.set('seriesId', seriesId)
  url.searchParams.set('email', normalized)
  url.searchParams.set('exp', String(exp))
  url.searchParams.set('token', token)
  return { url: url.toString(), exp, token }
}

export function buildSeriesUnsubscribeUrls(
  seriesId: string,
  email: string,
  appOrigin?: string
): { pageUrl: string; apiUrl: string; token: string } {
  const normalized = normalizeSubscriberEmail(email)
  const token = createSeriesUnsubscribeToken(seriesId, normalized)
  const base = (appOrigin || getAppBaseUrl()).replace(/\/$/, '')
  const pageUrl = new URL(SERIES_UNSUBSCRIBE_PATH, `${base}/`)
  pageUrl.searchParams.set('seriesId', seriesId)
  pageUrl.searchParams.set('email', normalized)
  pageUrl.searchParams.set('token', token)

  const apiUrl = new URL(SERIES_UNSUBSCRIBE_API_PATH, `${base}/`)
  apiUrl.searchParams.set('seriesId', seriesId)
  apiUrl.searchParams.set('email', normalized)
  apiUrl.searchParams.set('token', token)

  return {
    pageUrl: pageUrl.toString(),
    apiUrl: apiUrl.toString(),
    token,
  }
}

interface LocalizedStrings {
  confirmSubject: (seriesTitle: string) => string
  confirmHeading: (seriesTitle: string) => string
  confirmBodySelf: (seriesTitle: string) => string
  confirmBodyInvited: (seriesTitle: string, inviter: string) => string
  confirmCta: string
  premiereSubject: (seriesTitle: string, epNum: number, epTitle: string) => string
  premierePreheader: (seriesTitle: string, epNum: number) => string
  premiereBadge: (epNum: number) => string
  premiereGreeting: (name?: string | null) => string
  watchCta: string
  watchOnYoutubeLabel: string
  hypeCtaHeadline: string
  hypeCtaBody: string
  joinSeriesLabel: string
  unsubscribeLabel: string
  whyReceivedConfirm: string
  whyReceivedPremiere: (seriesTitle: string) => string
}

const LOCALIZED_COPY: Record<string, LocalizedStrings> = {
  en: {
    confirmSubject: (s) => `Confirm episode alerts for ${s}`,
    confirmHeading: (s) => `Follow ${s}`,
    confirmBodySelf: (s) =>
      `Confirm your email to receive notifications whenever a new episode of "${s}" is released.`,
    confirmBodyInvited: (s, inviter) =>
      `${inviter} invited you to follow "${s}" and receive notifications when new episodes arrive.`,
    confirmCta: 'Confirm Episode Alerts',
    premiereSubject: (s, n, t) => `New Episode: ${s} — Ep. ${n}: ${t}`,
    premierePreheader: (s, n) => `Episode ${n} of ${s} is now ready to watch.`,
    premiereBadge: (n) => `Episode ${n} Premiere`,
    premiereGreeting: (name) => (name ? `Hi ${name},` : 'Hello,'),
    watchCta: 'Watch Episode Now',
    watchOnYoutubeLabel: 'Watch on YouTube',
    hypeCtaHeadline: 'Help push this release onto the YouTube Hype Leaderboard!',
    hypeCtaBody:
      'If you enjoy this episode, tap the free Hype button under the video on YouTube within the first 7 days — small channels get a huge discovery boost from early fan Hypes.',
    joinSeriesLabel: 'Want to add another chapter to this series?',
    unsubscribeLabel: 'Unsubscribe from this series',
    whyReceivedConfirm: 'You received this message because your email was entered to follow this series.',
    whyReceivedPremiere: (s) => `You received this alert because you subscribed to episode updates for "${s}".`,
  },
  es: {
    confirmSubject: (s) => `Confirma alertas de episodios para ${s}`,
    confirmHeading: (s) => `Seguir ${s}`,
    confirmBodySelf: (s) =>
      `Confirma tu correo para recibir un aviso cada vez que se estrene un nuevo episodio de "${s}".`,
    confirmBodyInvited: (s, inviter) =>
      `${inviter} te invitó a seguir "${s}" y recibir avisos cuando lleguen nuevos episodios.`,
    confirmCta: 'Confirmar suscripción',
    premiereSubject: (s, n, t) => `Nuevo episodio: ${s} — Ep. ${n}: ${t}`,
    premierePreheader: (s, n) => `El episodio ${n} de ${s} ya está disponible para ver.`,
    premiereBadge: (n) => `Estreno · Episodio ${n}`,
    premiereGreeting: (name) => (name ? `Hola ${name},` : 'Hola,'),
    watchCta: 'Ver episodio ahora',
    watchOnYoutubeLabel: 'Ver en YouTube',
    hypeCtaHeadline: '¡Ayúdanos a entrar en el ranking YouTube Hype!',
    hypeCtaBody:
      'Si disfrutas este episodio, pulsa el botón gratuito Hype debajo del video en YouTube durante los primeros 7 días para impulsar nuestro estudio independiente.',
    joinSeriesLabel: '¿Quieres agregar otro capítulo a esta serie?',
    unsubscribeLabel: 'Cancelar suscripción de esta serie',
    whyReceivedConfirm: 'Recibiste este mensaje porque tu correo se registró para seguir esta serie.',
    whyReceivedPremiere: (s) => `Recibiste este aviso porque te suscribiste a los estrenos de "${s}".`,
  },
  pt: {
    confirmSubject: (s) => `Confirme alertas de episódios para ${s}`,
    confirmHeading: (s) => `Acompanhar ${s}`,
    confirmBodySelf: (s) =>
      `Confirme seu e-mail para ser avisado sempre que um novo episódio de "${s}" for lançado.`,
    confirmBodyInvited: (s, inviter) =>
      `${inviter} convidou você para acompanhar "${s}" e receber avisos de novos episódios.`,
    confirmCta: 'Confirmar inscrição',
    premiereSubject: (s, n, t) => `Novo episódio: ${s} — Ep. ${n}: ${t}`,
    premierePreheader: (s, n) => `O episódio ${n} de ${s} já está pronto para assistir.`,
    premiereBadge: (n) => `Estreia · Episódio ${n}`,
    premiereGreeting: (name) => (name ? `Olá ${name},` : 'Olá,'),
    watchCta: 'Assistir agora',
    watchOnYoutubeLabel: 'Assistir no YouTube',
    hypeCtaHeadline: 'Ajude este lançamento a entrar no ranking YouTube Hype!',
    hypeCtaBody:
      'Se você gostar do episódio, toque no botão gratuito Hype abaixo do vídeo no YouTube nos primeiros 7 dias para impulsionar nosso estúdio independente.',
    joinSeriesLabel: 'Quer adicionar outro capítulo a esta série?',
    unsubscribeLabel: 'Cancelar inscrição desta série',
    whyReceivedConfirm: 'Você recebeu este e-mail porque seu endereço foi inscrito para acompanhar esta série.',
    whyReceivedPremiere: (s) => `Você recebeu este aviso porque se inscreveu nas novidades de "${s}".`,
  },
  hi: {
    confirmSubject: (s) => `${s} के नए एपिसोड अलर्ट की पुष्टि करें`,
    confirmHeading: (s) => `${s} को फॉलो करें`,
    confirmBodySelf: (s) =>
      `"${s}" का नया एपिसोड आने पर सूचना पाने के लिए अपने ईमेल की पुष्टि करें।`,
    confirmBodyInvited: (s, inviter) =>
      `${inviter} ने आपको "${s}" को फॉलो करने और नए एपिसोड की सूचना पाने के लिए आमंत्रित किया है।`,
    confirmCta: 'अलर्ट की पुष्टि करें',
    premiereSubject: (s, n, t) => `नया एपिसोड: ${s} — Ep. ${n}: ${t}`,
    premierePreheader: (s, n) => `${s} का एपिसोड ${n} देखने के लिए तैयार है।`,
    premiereBadge: (n) => `एपिसोड ${n} प्रीमियर`,
    premiereGreeting: (name) => (name ? `नमस्ते ${name},` : 'नमस्ते,'),
    watchCta: 'अभी एपिसोड देखें',
    watchOnYoutubeLabel: 'YouTube पर देखें',
    hypeCtaHeadline: 'इस एपिसोड को YouTube Hype लीडरबोर्ड तक पहुँचाने में मदद करें!',
    hypeCtaBody:
      'यदि आपको यह एपिसोड पसंद आए, तो पहले 7 दिनों के भीतर YouTube पर वीडियो के नीचे मुफ़्त Hype बटन दबाएँ।',
    joinSeriesLabel: 'क्या आप इस सीरीज़ में एक और अध्याय जोड़ना चाहते हैं?',
    unsubscribeLabel: 'इस सीरीज़ से अनसब्सक्राइब करें',
    whyReceivedConfirm: 'आपको यह संदेश इस सीरीज़ को फॉलो करने के अनुरोध के कारण मिला है।',
    whyReceivedPremiere: (s) => `आपको यह सूचना इसलिए मिली क्योंकि आपने "${s}" के नए एपिसोड के लिए सब्सक्राइब किया था।`,
  },
  zh: {
    confirmSubject: (s) => `确认订阅《${s}》新剧集提醒`,
    confirmHeading: (s) => `订阅《${s}》`,
    confirmBodySelf: (s) => `请确认您的邮箱，以便在《${s}》发布新剧集时第一时间收到通知。`,
    confirmBodyInvited: (s, inviter) =>
      `${inviter} 邀请您订阅《${s}》，在新剧集上线时收到提醒。`,
    confirmCta: '确认订阅提醒',
    premiereSubject: (s, n, t) => `新剧集上线：《${s}》第 ${n} 集：${t}`,
    premierePreheader: (s, n) => `《${s}》第 ${n} 集现已上线，点击立即观看。`,
    premiereBadge: (n) => `第 ${n} 集首映`,
    premiereGreeting: (name) => (name ? `您好 ${name}，` : '您好，'),
    watchCta: '立即观看本集',
    watchOnYoutubeLabel: '在 YouTube 观看',
    hypeCtaHeadline: '助力本集冲上 YouTube Hype 热门榜单！',
    hypeCtaBody:
      '如果您喜欢本集内容，请在上线 7 天内点击 YouTube 视频下方的免费 Hype 按钮，为我们的独立工作室助力。',
    joinSeriesLabel: '想为这个系列添加新的篇章吗？',
    unsubscribeLabel: '退订此系列通知',
    whyReceivedConfirm: '您收到此邮件是因为有人使用此邮箱订阅了该系列更新。',
    whyReceivedPremiere: (s) => `您收到此通知是因为您已订阅《${s}》的新剧集提醒。`,
  },
  ar: {
    confirmSubject: (s) => `تأكيد تنبيهات الحلقات الجديدة لـ ${s}`,
    confirmHeading: (s) => `متابعة ${s}`,
    confirmBodySelf: (s) => `يرجى تأكيد بريدك الإلكتروني لتلقي إشعار فور صدور حلقة جديدة من "${s}".`,
    confirmBodyInvited: (s, inviter) =>
      `دعاك ${inviter} لمتابعة "${s}" وتلقي إشعارات عند صدور الحلقات الجديدة.`,
    confirmCta: 'تأكيد الاشتراك',
    premiereSubject: (s, n, t) => `حلقة جديدة: ${s} — الحلقة ${n}: ${t}`,
    premierePreheader: (s, n) => `الحلقة ${n} من ${s} جاهزة للمشاهدة الآن.`,
    premiereBadge: (n) => `عرض أول · الحلقة ${n}`,
    premiereGreeting: (name) => (name ? `مرحباً ${name}،` : 'مرحباً،'),
    watchCta: 'شاهد الحلقة الآن',
    watchOnYoutubeLabel: 'شاهد على يوتيوب',
    hypeCtaHeadline: 'ساعدنا في الوصول إلى قائمة YouTube Hype!',
    hypeCtaBody:
      'إذا أعجبتك الحلقة، اضغط على زر Hype المجاني أسفل الفيديو على يوتيوب خلال أول 7 أيام لدعم هذا العمل المستقل.',
    joinSeriesLabel: 'هل ترغب في إضافة فصل جديد إلى هذه السلسلة؟',
    unsubscribeLabel: 'إلغاء الاشتراك من هذه السلسلة',
    whyReceivedConfirm: 'تلقيت هذه الرسالة لأنه تم إدخال بريدك لمتابعة هذه السلسلة.',
    whyReceivedPremiere: (s) => `تلقيت هذا الإشعار لأنك مشترك في تنبيهات "${s}".`,
  },
  th: {
    confirmSubject: (s) => `ยืนยันรับแจ้งเตือนตอนใหม่ของ ${s}`,
    confirmHeading: (s) => `ติดตาม ${s}`,
    confirmBodySelf: (s) => `ยืนยันอีเมลของคุณเพื่อรับการแจ้งเตือนทุกครั้งที่มีตอนใหม่ของ "${s}" เผยแพร่`,
    confirmBodyInvited: (s, inviter) =>
      `${inviter} เชิญคุณติดตาม "${s}" เพื่อรับการแจ้งเตือนเมื่อมีตอนใหม่`,
    confirmCta: 'ยืนยันการรับแจ้งเตือน',
    premiereSubject: (s, n, t) => `ตอนใหม่พร้อมรับชม: ${s} — ตอนที่ ${n}: ${t}`,
    premierePreheader: (s, n) => `ตอนที่ ${n} ของ ${s} พร้อมให้รับชมแล้ว`,
    premiereBadge: (n) => `เปิดตัว · ตอนที่ ${n}`,
    premiereGreeting: (name) => (name ? `สวัสดีคุณ ${name},` : 'สวัสดี,'),
    watchCta: 'รับชมตอนนี้เลย',
    watchOnYoutubeLabel: 'รับชมบน YouTube',
    hypeCtaHeadline: 'ช่วยดันตอนนี้ขึ้นอันดับ YouTube Hype!',
    hypeCtaBody:
      'หากชื่นชอบตอนนี้ อย่าลืมกดปุ่ม Hype ฟรีใต้คลิปบน YouTube ภายใน 7 วันแรก เพื่อช่วยสนับสนุนสตูดิโออิสระของเรา',
    joinSeriesLabel: 'ต้องการเพิ่มเรื่องราวตอนใหม่ในซีรีส์นี้ไหม?',
    unsubscribeLabel: 'ยกเลิกรับข่าวสารจากซีรีส์นี้',
    whyReceivedConfirm: 'คุณได้รับอีเมลนี้เนื่องจากมีการลงทะเบียนติดตามซีรีส์นี้',
    whyReceivedPremiere: (s) => `คุณได้รับแจ้งเตือนนี้เนื่องจากคุณได้ติดตามตอนใหม่ของ "${s}"`,
  },
}

export function getLocalizedSeriesEmailStrings(lang: string): LocalizedStrings {
  const normalized = normalizeSubscriberLanguage(lang)
  return LOCALIZED_COPY[normalized] || LOCALIZED_COPY.en
}

function renderSeriesEmailShell(args: {
  lang: string
  preheader: string
  heading: string
  badge?: string
  thumbnailUrl?: string
  bodyHtml: string
  ctaLabel: string
  ctaUrl: string
  secondaryLink?: { label: string; url: string }
  whyReceived: string
  unsubscribeUrl: string
  unsubscribeLabel: string
  branding?: SeriesPublishingBranding
}): string {
  const dir = normalizeSubscriberLanguage(args.lang) === 'ar' ? 'rtl' : 'ltr'
  const accent = args.branding?.accentColor || '#0891b2'
  const brandLabel = args.branding?.studioName || BRAND.name

  const thumbBlock = args.thumbnailUrl
    ? `<div style="margin:0 0 20px;border-radius:10px;overflow:hidden;border:1px solid #1e293b;">
         <a href="${escapeHtml(args.ctaUrl)}" style="display:block;text-decoration:none;">
           <img src="${escapeHtml(args.thumbnailUrl)}" alt="${escapeHtml(args.heading)}" width="536" style="display:block;width:100%;height:auto;border:0;" />
         </a>
       </div>`
    : ''

  const secondaryBlock = args.secondaryLink
    ? `<p style="margin:0 0 16px;font-size:14px;line-height:22px;color:#cbd5e1;">
         <a href="${escapeHtml(args.secondaryLink.url)}" style="color:#38bdf8;text-decoration:underline;">${escapeHtml(args.secondaryLink.label)}</a>
       </p>`
    : ''

  return `<!DOCTYPE html>
<html lang="${escapeHtml(normalizeSubscriberLanguage(args.lang))}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(args.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#020617;color:#e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(args.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#020617;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#0f172a;border:1px solid #1e293b;border-radius:14px;">
          <tr>
            <td style="padding:24px 32px 12px;">
              <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${escapeHtml(accent)};">${escapeHtml(brandLabel)}</p>
              ${args.badge ? `<p style="margin:8px 0 0;font-size:12px;font-weight:600;color:#fbbf24;">${escapeHtml(args.badge)}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding:4px 32px 16px;">
              <h1 style="margin:0 0 16px;font-size:24px;line-height:32px;color:#f8fafc;">${escapeHtml(args.heading)}</h1>
              ${thumbBlock}
              ${args.bodyHtml}
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 16px;">
                <tr>
                  <td style="border-radius:8px;background:${escapeHtml(accent)};">
                    <a href="${escapeHtml(args.ctaUrl)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(args.ctaLabel)}</a>
                  </td>
                </tr>
              </table>
              ${secondaryBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px 24px;border-top:1px solid #1e293b;">
              <p style="margin:0 0 10px;font-size:12px;line-height:18px;color:#94a3b8;">${escapeHtml(args.whyReceived)}</p>
              <p style="margin:0 0 10px;font-size:12px;line-height:18px;color:#94a3b8;"><a href="${escapeHtml(args.unsubscribeUrl)}" style="color:#38bdf8;">${escapeHtml(args.unsubscribeLabel)}</a></p>
              ${
                args.branding?.hideSceneFlowBadge
                  ? ''
                  : `<p style="margin:0;font-size:11px;line-height:17px;color:#64748b;">${escapeHtml(LEGAL_COMPANY_NAME)} · ${escapeHtml(LEGAL_ADDRESS)} · <a href="mailto:${LEGAL_SUPPORT_EMAIL}" style="color:#64748b;">${LEGAL_SUPPORT_EMAIL}</a></p>`
              }
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export function buildSeriesConfirmationEmail(args: {
  seriesId: string
  seriesTitle: string
  email: string
  preferredLanguage: string
  source: SeriesSubscriberSource
  inviterName?: string
  branding?: SeriesPublishingBranding
  appOrigin?: string
  now?: number
}): {
  subject: string
  html: string
  text: string
  headers: Record<string, string>
  confirmUrl: string
  unsubscribeUrl: string
} {
  const lang = normalizeSubscriberLanguage(args.preferredLanguage)
  const copy = getLocalizedSeriesEmailStrings(lang)
  const { url: confirmUrl } = buildSeriesConfirmUrl(args.seriesId, args.email, {
    appOrigin: args.appOrigin,
    now: args.now,
  })
  const { pageUrl: unsubscribeUrl, apiUrl: unsubscribeApiUrl } = buildSeriesUnsubscribeUrls(
    args.seriesId,
    args.email,
    args.appOrigin
  )

  const bodyCopy =
    args.source === 'creator_invite'
      ? copy.confirmBodyInvited(
          args.seriesTitle,
          args.inviterName || args.branding?.studioName || 'The series organizer'
        )
      : copy.confirmBodySelf(args.seriesTitle)

  const html = renderSeriesEmailShell({
    lang,
    preheader: bodyCopy,
    heading: copy.confirmHeading(args.seriesTitle),
    bodyHtml: `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#e2e8f0;">${escapeHtml(bodyCopy)}</p>`,
    ctaLabel: copy.confirmCta,
    ctaUrl: confirmUrl,
    whyReceived: copy.whyReceivedConfirm,
    unsubscribeUrl,
    unsubscribeLabel: copy.unsubscribeLabel,
    branding: args.branding,
  })

  const text = [
    copy.confirmHeading(args.seriesTitle),
    '',
    bodyCopy,
    '',
    `${copy.confirmCta}: ${confirmUrl}`,
    '',
    `${copy.unsubscribeLabel}: ${unsubscribeUrl}`,
  ].join('\n')

  return {
    subject: copy.confirmSubject(args.seriesTitle),
    html,
    text,
    headers: listUnsubscribeHeaders(unsubscribeApiUrl),
    confirmUrl,
    unsubscribeUrl,
  }
}

export function buildSeriesEpisodePremiereEmail(args: {
  seriesId: string
  seriesTitle: string
  episodeNumber: number
  episodeTitle: string
  episodeSummary?: string
  thumbnailUrl?: string
  watchUrl: string
  youtubeUrl?: string
  personalNote?: string
  joinCode?: string
  joinUrl?: string
  includeYouTubeHypeCta?: boolean
  recipientEmail: string
  recipientName?: string | null
  preferredLanguage: string
  branding?: SeriesPublishingBranding
  appOrigin?: string
}): {
  subject: string
  html: string
  text: string
  headers: Record<string, string>
  unsubscribeUrl: string
} {
  const lang = normalizeSubscriberLanguage(args.preferredLanguage)
  const copy = getLocalizedSeriesEmailStrings(lang)
  const { pageUrl: unsubscribeUrl, apiUrl: unsubscribeApiUrl } = buildSeriesUnsubscribeUrls(
    args.seriesId,
    args.recipientEmail,
    args.appOrigin
  )

  const paragraphs: string[] = [
    `<p style="margin:0 0 14px;font-size:15px;line-height:24px;color:#e2e8f0;">${escapeHtml(copy.premiereGreeting(args.recipientName))}</p>`,
  ]

  if (args.personalNote?.trim()) {
    paragraphs.push(
      `<blockquote style="margin:0 0 16px;padding:12px 16px;border-left:3px solid #38bdf8;background:#1e293b;border-radius:6px;font-size:14px;line-height:22px;color:#f1f5f9;">${escapeHtml(args.personalNote.trim())}</blockquote>`
    )
  }

  if (args.episodeSummary?.trim()) {
    paragraphs.push(
      `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#cbd5e1;">${escapeHtml(args.episodeSummary.trim())}</p>`
    )
  }

  if (args.includeYouTubeHypeCta && args.youtubeUrl) {
    paragraphs.push(
      `<div style="margin:14px 0 16px;padding:14px 16px;border-radius:10px;background:#1e1b4b;border:1px solid #4f46e5;">
         <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#c7d2fe;">🔥 ${escapeHtml(copy.hypeCtaHeadline)}</p>
         <p style="margin:0;font-size:13px;line-height:20px;color:#e2e8f0;">${escapeHtml(copy.hypeCtaBody)}</p>
       </div>`
    )
  }

  if (args.joinCode && args.joinUrl) {
    paragraphs.push(
      `<p style="margin:14px 0 0;padding:12px 14px;border-radius:8px;background:#0b1324;border:1px solid #1e293b;font-size:13px;line-height:20px;color:#cbd5e1;">${escapeHtml(copy.joinSeriesLabel)}<br /><a href="${escapeHtml(args.joinUrl)}" style="color:#38bdf8;">${escapeHtml(args.joinUrl)}</a> · <strong>${escapeHtml(args.joinCode)}</strong></p>`
    )
  }

  const html = renderSeriesEmailShell({
    lang,
    preheader: copy.premierePreheader(args.seriesTitle, args.episodeNumber),
    badge: copy.premiereBadge(args.episodeNumber),
    heading: `${args.seriesTitle} — ${args.episodeTitle}`,
    thumbnailUrl: args.thumbnailUrl,
    bodyHtml: paragraphs.join(''),
    ctaLabel: copy.watchCta,
    ctaUrl: args.watchUrl,
    secondaryLink:
      args.youtubeUrl && args.youtubeUrl !== args.watchUrl
        ? { label: copy.watchOnYoutubeLabel, url: args.youtubeUrl }
        : undefined,
    whyReceived: copy.whyReceivedPremiere(args.seriesTitle),
    unsubscribeUrl,
    unsubscribeLabel: copy.unsubscribeLabel,
    branding: args.branding,
  })

  const text = [
    `${copy.premiereBadge(args.episodeNumber)} — ${args.seriesTitle}`,
    args.episodeTitle,
    '',
    copy.premiereGreeting(args.recipientName),
    args.personalNote?.trim() || '',
    args.episodeSummary?.trim() || '',
    '',
    `${copy.watchCta}: ${args.watchUrl}`,
    args.youtubeUrl && args.youtubeUrl !== args.watchUrl
      ? `${copy.watchOnYoutubeLabel}: ${args.youtubeUrl}`
      : '',
    args.includeYouTubeHypeCta && args.youtubeUrl
      ? `${copy.hypeCtaHeadline} ${copy.hypeCtaBody}`
      : '',
    args.joinCode && args.joinUrl
      ? `${copy.joinSeriesLabel} ${args.joinUrl} (Code: ${args.joinCode})`
      : '',
    '',
    `${copy.unsubscribeLabel}: ${unsubscribeUrl}`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')

  return {
    subject: copy.premiereSubject(args.seriesTitle, args.episodeNumber, args.episodeTitle),
    html,
    text,
    headers: listUnsubscribeHeaders(unsubscribeApiUrl),
    unsubscribeUrl,
  }
}

/**
 * Generates a ready-to-paste announcement message for Private Facebook Groups,
 * WhatsApp family chats, and SMS messages.
 */
export function buildFamilyShareAnnouncement(args: {
  seriesTitle: string
  episodeNumber: number
  episodeTitle: string
  mode: SeriesPublishingMode
  watchUrl?: string
  youtubeUrl?: string
  joinCode?: string
  joinUrl?: string
  personalNote?: string
  includeYouTubeHypeCta?: boolean
}): string {
  const primaryLink = args.youtubeUrl || args.watchUrl
  const header =
    args.mode === 'family_legacy'
      ? `New chapter in ${args.seriesTitle} — Episode ${args.episodeNumber}: ${args.episodeTitle}`
      : `${args.seriesTitle} · Episode ${args.episodeNumber} is live: ${args.episodeTitle}`

  const lines = [
    header,
    args.personalNote?.trim() || undefined,
    primaryLink ? `Watch here: ${primaryLink}` : undefined,
    args.mode === 'creator_public' && args.includeYouTubeHypeCta && args.youtubeUrl
      ? 'If you enjoy this release, tap the free Hype button on YouTube within the first 7 days to help boost our channel!'
      : undefined,
    args.watchUrl && args.youtubeUrl && args.watchUrl !== args.youtubeUrl
      ? `Series Premiere Hub (all languages & episode alerts): ${args.watchUrl}`
      : undefined,
    args.joinCode && args.joinUrl
      ? `Want to add another chapter? Visit ${args.joinUrl} (Series Code: ${args.joinCode})`
      : undefined,
  ].filter(Boolean)

  return lines.join('\n\n')
}

export type SubscribeRequestOutcome =
  | { status: 'confirmation_sent'; subscriberId: string }
  | { status: 'already_confirmed'; subscriberId: string }
  | { status: 'cooldown'; retryAfterSec: number }

export async function requestSeriesSubscription(args: {
  series: Series
  email: string
  displayName?: string | null
  preferredLanguage?: string
  source: SeriesSubscriberSource
  invitedByUserId?: string | null
  inviterName?: string
  appOrigin?: string
}): Promise<SubscribeRequestOutcome> {
  await ensureSeriesPublishingSchema()

  const normalized = normalizeSubscriberEmail(args.email)
  if (!isValidSubscriberEmail(normalized)) {
    throw new Error('Please enter a valid email address')
  }

  const preferredLanguage = normalizeSubscriberLanguage(args.preferredLanguage || 'en')
  const publishing = getSeriesPublishingConfig(
    (args.series.metadata || {}) as Record<string, unknown>,
    args.series.title
  )

  const existing = await SeriesSubscriber.findOne({
    where: { series_id: args.series.id, email_normalized: normalized },
  })

  if (existing && existing.status === 'confirmed') {
    // Allow preferred language / display name update without re-emailing
    if (
      existing.preferred_language !== preferredLanguage ||
      (args.displayName?.trim() && existing.display_name !== args.displayName.trim())
    ) {
      await existing.update({
        preferred_language: preferredLanguage,
        display_name: args.displayName?.trim() || existing.display_name,
      })
    }
    return { status: 'already_confirmed', subscriberId: existing.id }
  }

  if (existing?.last_confirm_sent_at) {
    const elapsedMs = Date.now() - new Date(existing.last_confirm_sent_at).getTime()
    if (elapsedMs < SERIES_CONFIRM_RESEND_COOLDOWN_MS) {
      return {
        status: 'cooldown',
        retryAfterSec: Math.ceil((SERIES_CONFIRM_RESEND_COOLDOWN_MS - elapsedMs) / 1000),
      }
    }
  }

  const now = new Date()
  let subscriber: SeriesSubscriber
  if (existing) {
    await existing.update({
      email: args.email.trim(),
      display_name: args.displayName?.trim() || existing.display_name,
      preferred_language: preferredLanguage,
      source: args.source,
      status: 'pending',
      unsubscribed_at: null,
      last_confirm_sent_at: now,
    })
    subscriber = existing
  } else {
    subscriber = await SeriesSubscriber.create({
      series_id: args.series.id,
      email: args.email.trim(),
      email_normalized: normalized,
      display_name: args.displayName?.trim() || null,
      preferred_language: preferredLanguage,
      source: args.source,
      status: 'pending',
      invited_by_user_id: args.invitedByUserId || null,
      last_confirm_sent_at: now,
    })
  }

  const mail = buildSeriesConfirmationEmail({
    seriesId: args.series.id,
    seriesTitle: args.series.title,
    email: normalized,
    preferredLanguage,
    source: args.source,
    inviterName: args.inviterName,
    branding: publishing.branding,
    appOrigin: args.appOrigin,
  })

  await sendEmail({
    to: normalized,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    from: getResendFromEmail(),
    headers: mail.headers,
    allowFallbackFrom: true,
  })

  return { status: 'confirmation_sent', subscriberId: subscriber.id }
}

export type ConfirmSeriesResult =
  | { status: 'confirmed' | 'already'; seriesTitle?: string; premiereHubUrl?: string }
  | { status: 'expired' | 'invalid' }

export async function confirmSeriesSubscription(
  seriesId: string,
  email: string,
  token: string,
  expStr: string,
  appOrigin?: string
): Promise<ConfirmSeriesResult> {
  const expMs = Number(expStr)
  const check = verifySeriesConfirmToken(seriesId, email, token, expMs)
  if (!check.ok) {
    return { status: check.reason }
  }

  await ensureSeriesPublishingSchema()
  const normalized = normalizeSubscriberEmail(email)
  const subscriber = await SeriesSubscriber.findOne({
    where: { series_id: seriesId, email_normalized: normalized },
  })
  if (!subscriber) {
    return { status: 'invalid' }
  }

  const series = await Series.findByPk(seriesId, { attributes: ['id', 'title', 'metadata'] })
  const meta = (series?.metadata || {}) as Record<string, unknown>
  const shareToken = typeof meta.shareToken === 'string' ? meta.shareToken : undefined
  const premiereHubUrl = buildSeriesPremiereHubUrl(shareToken, appOrigin)

  if (subscriber.status === 'confirmed') {
    return { status: 'already', seriesTitle: series?.title, premiereHubUrl }
  }

  await subscriber.update({
    status: 'confirmed',
    confirmed_at: new Date(),
    unsubscribed_at: null,
  })

  return { status: 'confirmed', seriesTitle: series?.title, premiereHubUrl }
}

export type UnsubscribeSeriesResult =
  | { status: 'unsubscribed' | 'already'; seriesTitle?: string }
  | { status: 'invalid' }

export async function unsubscribeSeriesEmail(
  seriesId: string,
  email: string,
  token: string
): Promise<UnsubscribeSeriesResult> {
  if (!verifySeriesUnsubscribeToken(seriesId, email, token)) {
    return { status: 'invalid' }
  }

  await ensureSeriesPublishingSchema()
  const normalized = normalizeSubscriberEmail(email)
  const subscriber = await SeriesSubscriber.findOne({
    where: { series_id: seriesId, email_normalized: normalized },
  })
  const series = await Series.findByPk(seriesId, { attributes: ['id', 'title'] })

  if (!subscriber) {
    return { status: 'already', seriesTitle: series?.title }
  }

  if (subscriber.status === 'unsubscribed') {
    return { status: 'already', seriesTitle: series?.title }
  }

  await subscriber.update({
    status: 'unsubscribed',
    unsubscribed_at: new Date(),
  })

  return { status: 'unsubscribed', seriesTitle: series?.title }
}

export async function dispatchSeriesEpisodePremiereAlerts(args: {
  series: Series
  episodeId: string
  triggeredByUserId?: string | null
  personalNote?: string
  dryRun?: boolean
  force?: boolean
  appOrigin?: string
}): Promise<{
  dispatchId?: string
  dryRun: boolean
  recipientCount: number
  sentCount: number
  failedCount: number
  languagesBreakdown: Record<string, number>
  shareAnnouncement: string
}> {
  await ensureSeriesPublishingSchema()

  const blueprint = (args.series.episode_blueprints || []).find(
    (ep) => ep.id === args.episodeId
  )
  if (!blueprint) {
    throw new Error('Episode not found in series')
  }

  const metadata = { ...(args.series.metadata || {}) } as Record<string, unknown>
  const publishing = getSeriesPublishingConfig(metadata, args.series.title)
  const epRec = publishing.episodes[blueprint.id]

  const shareToken = typeof metadata.shareToken === 'string' ? metadata.shareToken : undefined
  const basePremiereUrl = buildSeriesPremiereHubUrl(shareToken, args.appOrigin)
  const youtubeUrl = epRec?.youtube?.videoUrl
  const joinCode =
    publishing.joinCode?.enabled && publishing.joinCode.code
      ? publishing.joinCode.code
      : undefined
  const joinUrl = joinCode
    ? buildSeriesJoinUrl(joinCode, {
        studioIntakeToken: publishing.joinCode?.studioIntakeToken,
        appOrigin: args.appOrigin,
      })
    : undefined

  const confirmedSubscribers = await SeriesSubscriber.findAll({
    where: {
      series_id: args.series.id,
      status: 'confirmed',
    },
    order: [['created_at', 'ASC']],
  })

  const languagesBreakdown: Record<string, number> = {}
  for (const sub of confirmedSubscribers) {
    const lang = normalizeSubscriberLanguage(sub.preferred_language)
    languagesBreakdown[lang] = (languagesBreakdown[lang] || 0) + 1
  }

  const primaryWatchUrl = basePremiereUrl
    ? `${basePremiereUrl}?ep=${blueprint.episodeNumber}`
    : youtubeUrl || ''

  const includeYouTubeHypeCta = Boolean(
    publishing.mode === 'creator_public' && publishing.youtube.hypeCtaEnabled !== false
  )

  const shareAnnouncement = buildFamilyShareAnnouncement({
    seriesTitle: args.series.title,
    episodeNumber: blueprint.episodeNumber,
    episodeTitle: blueprint.title,
    mode: publishing.mode,
    watchUrl: primaryWatchUrl || undefined,
    youtubeUrl,
    joinCode,
    joinUrl,
    personalNote: args.personalNote,
    includeYouTubeHypeCta,
  })

  if (args.dryRun) {
    return {
      dryRun: true,
      recipientCount: confirmedSubscribers.length,
      sentCount: 0,
      failedCount: 0,
      languagesBreakdown,
      shareAnnouncement,
    }
  }

  if (!args.force) {
    const recentDispatch = await SeriesNotificationDispatch.findOne({
      where: {
        series_id: args.series.id,
        episode_id: blueprint.id,
        created_at: {
          [Op.gte]: new Date(Date.now() - SERIES_DISPATCH_COOLDOWN_MS),
        },
      },
      order: [['created_at', 'DESC']],
    })
    if (recentDispatch) {
      throw new Error(
        'An alert for this episode was just sent within the last 5 minutes. Wait a moment or pass force=true to resend.'
      )
    }
  }

  const dispatch = await SeriesNotificationDispatch.create({
    series_id: args.series.id,
    episode_id: blueprint.id,
    episode_number: blueprint.episodeNumber,
    triggered_by_user_id: args.triggeredByUserId || null,
    personal_note: args.personalNote?.trim() || null,
    recipient_count: confirmedSubscribers.length,
    sent_count: 0,
    failed_count: 0,
    languages_breakdown: languagesBreakdown,
    status: 'sending',
  })

  let sentCount = 0
  let failedCount = 0

  const chunkSize = 10
  for (let i = 0; i < confirmedSubscribers.length; i += chunkSize) {
    const batch = confirmedSubscribers.slice(i, i + chunkSize)
    const results = await Promise.allSettled(
      batch.map(async (sub) => {
        const lang = normalizeSubscriberLanguage(sub.preferred_language)
        const locMeta =
          epRec?.metadataByLanguage?.[lang] ||
          epRec?.metadataByLanguage?.[publishing.defaultLanguages[0] || 'en']
        const watchUrl = basePremiereUrl
          ? `${basePremiereUrl}?ep=${blueprint.episodeNumber}&lang=${encodeURIComponent(lang)}`
          : epRec?.watchUrlsByLanguage?.[lang] || youtubeUrl || getAppBaseUrl()

        const mail = buildSeriesEpisodePremiereEmail({
          seriesId: args.series.id,
          seriesTitle: args.series.title,
          episodeNumber: blueprint.episodeNumber,
          episodeTitle: locMeta?.title || blueprint.title,
          episodeSummary: blueprint.synopsis || blueprint.logline,
          thumbnailUrl: epRec?.thumbnailUrl,
          watchUrl,
          youtubeUrl,
          personalNote: args.personalNote,
          joinCode,
          joinUrl,
          includeYouTubeHypeCta,
          recipientEmail: sub.email_normalized,
          recipientName: sub.display_name,
          preferredLanguage: lang,
          branding: publishing.branding,
          appOrigin: args.appOrigin,
        })

        await sendEmail({
          to: sub.email_normalized,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          from: getResendFromEmail(),
          headers: mail.headers,
          allowFallbackFrom: true,
        })
      })
    )

    for (const r of results) {
      if (r.status === 'fulfilled') sentCount += 1
      else failedCount += 1
    }
  }

  const finalStatus =
    failedCount > 0 && sentCount > 0
      ? 'partial_failure'
      : failedCount > 0 && confirmedSubscribers.length > 0
        ? 'partial_failure'
        : 'completed'

  await dispatch.update({
    sent_count: sentCount,
    failed_count: failedCount,
    status: finalStatus,
    completed_at: new Date(),
  })

  // Record latest notification metadata on the Series publishing ledger
  publishing.episodes[blueprint.id] = {
    ...(epRec || {
      episodeId: blueprint.id,
      episodeNumber: blueprint.episodeNumber,
      projectId: blueprint.projectId,
      publishedToPremierePage: true,
    }),
    lastNotificationDispatchId: dispatch.id,
    lastNotifiedAt: new Date().toISOString(),
    lastNotifiedCount: sentCount,
  }
  metadata.publishing = publishing
  await args.series.update({ metadata })

  return {
    dispatchId: dispatch.id,
    dryRun: false,
    recipientCount: confirmedSubscribers.length,
    sentCount,
    failedCount,
    languagesBreakdown,
    shareAnnouncement,
  }
}

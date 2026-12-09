import { buildOfficialEmail } from '@/lib/email/officialEmail'

export interface EapConfirmationEmailInput {
  email: string
  fullName?: string | null
  tierLabel: string
  appUrl: string
}

export interface EapConfirmationEmailResult {
  subject: string
  html: string
  text: string
  unsubscribeUrl: string
}

/**
 * Builds the branded HTML + plain-text confirmation email sent immediately
 * when a visitor submits an Early Access Program (EAP) request.
 */
export function buildEapConfirmationEmail(
  input: EapConfirmationEmailInput
): EapConfirmationEmailResult {
  const firstName = input.fullName?.trim().split(/\s+/)[0] || null
  const greeting = firstName ? `Hi ${firstName},` : 'Hello,'
  const unsubscribeUrl = `${input.appUrl}/unsubscribe?email=${encodeURIComponent(input.email)}`
  const signupUrl = `${input.appUrl}/login?mode=signup`

  const content = buildOfficialEmail({
    preheader:
      'Your SceneFlow AI Studio Early Access Program (EAP) request is confirmed — onboarding starts in January 2027.',
    heading: "You're on the Early Access List",
    paragraphs: [
      greeting,
      `Thank you for requesting early access to SceneFlow AI Studio (${input.tierLabel}). We have received your request and reserved your place in our Early Access Program (EAP) queue.`,
      `Our Early Access Program starts in January 2027. We will contact you directly at ${input.email} as soon as onboarding opens for your cohort.`,
      `Want a head start? You can create your free account anytime at ${signupUrl} using ${input.email} so your approved EAP access and Studio credits attach automatically when we launch. If you have questions or want to share more about your upcoming production, simply reply to this email.`,
    ],
    ctaLabel: 'Explore SceneFlow AI Studio',
    ctaUrl: input.appUrl,
    whyReceived: `You received this confirmation because an Early Access Program request was submitted for ${input.email} at SceneFlow AI Studio.`,
    unsubscribeUrl,
  })

  return {
    subject: 'Your SceneFlow AI Studio Early Access Request Is Confirmed (January 2027)',
    html: content.html,
    text: content.text,
    unsubscribeUrl,
  }
}

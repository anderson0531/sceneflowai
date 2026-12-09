import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildEapConfirmationEmail } from '@/lib/email/eapConfirmationEmail'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('Early Access Program (EAP) confirmation email & sfai.studio removal', () => {
  it('renders a branded HTML + text confirmation email stating EAP starts in January 2027', () => {
    const mail = buildEapConfirmationEmail({
      email: 'director@example.com',
      fullName: 'Luis Alejandro Chavez',
      tierLabel: 'Explorer Test Flight (750 cr)',
      appUrl: 'https://sceneflowai.studio',
    })

    expect(mail.subject).toContain('January 2027')
    expect(mail.html).toContain('<!DOCTYPE html>')
    expect(mail.html).toContain('Hi Luis,')
    expect(mail.html).toContain('Early Access Program starts in January 2027')
    expect(mail.html).toContain('director@example.com')
    expect(mail.html).toContain('support@sceneflowai.studio')
    expect(mail.html).toContain('SceneFlow LLC')
    expect(mail.html).not.toContain('sfai.studio')

    expect(mail.text).toContain('Early Access Program starts in January 2027')
    expect(mail.text).not.toContain('sfai.studio')
  })

  it('prevents live Resend endpoints from reading raw RESEND_FROM_EMAIL (legacy brian@sfai.studio)', () => {
    const files = [
      'src/app/api/access-requests/route.ts',
      'src/app/api/tour/[slug]/route.ts',
      'src/lib/credits/creditAuditEngine.ts',
    ]

    for (const file of files) {
      const src = readSource(file)
      expect(src, `${file} should use getResendFromEmail()`).toContain('getResendFromEmail()')
      expect(src, `${file} must not bypass getResendFromEmail with raw env`).not.toContain(
        'process.env.RESEND_FROM_EMAIL'
      )
    }

    const accessRoute = readSource('src/app/api/access-requests/route.ts')
    expect(accessRoute).toContain('buildEapConfirmationEmail')
    expect(accessRoute).toContain('allowFallbackFrom: false')
  })

  it('displays January 2027 EAP launch timing and confirmation email notice in PrelaunchAccessModal', () => {
    const modal = readSource('src/components/landing/PrelaunchAccessModal.tsx')
    expect(modal).toContain('Early Access Program (EAP) · Starts January 2027')
    expect(modal).toContain('Check your inbox:')
    expect(modal).toContain('support@sceneflowai.studio')
    expect(modal).toContain('January 2027')
  })
})

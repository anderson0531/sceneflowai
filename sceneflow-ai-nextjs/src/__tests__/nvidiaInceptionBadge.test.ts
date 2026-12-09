import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  NVIDIA_INCEPTION_TRADEMARK_NOTICE,
  NVIDIA_LOGO_SRC,
} from '@/components/landing/NvidiaInceptionBadge'

const ROOT = process.cwd()
const readSource = (relPath: string) => readFileSync(join(ROOT, relPath), 'utf8')

describe('NVIDIA Inception Program landing page badge & brand compliance', () => {
  it('bundles the official dark-background NVIDIA partner SVG in public/brand', () => {
    const svgPath = join(ROOT, 'public', NVIDIA_LOGO_SRC.replace(/^\//, ''))
    expect(existsSync(svgPath)).toBe(true)
    const svg = readFileSync(svgPath, 'utf8')
    expect(svg).toContain('#76b900')
    expect(svg).toContain('NVIDIA_Logo')
  })

  it('renders NvidiaInceptionBadge on the gateway strip, trust infrastructure strip, and footer with trademark attribution', () => {
    const gateway = readSource('src/components/landing/DualTrackGatewayStrip.tsx')
    const trust = readSource('src/components/landing/TrustSafeguardSection.tsx')
    const footer = readSource('src/app/components/Footer.tsx')

    expect(gateway).toContain('<NvidiaInceptionBadge')
    expect(trust).toContain('<NvidiaInceptionBadge')
    expect(footer).toContain('<NvidiaInceptionBadge variant="footer"')
    expect(footer).toContain('NVIDIA_INCEPTION_TRADEMARK_NOTICE')
    expect(NVIDIA_INCEPTION_TRADEMARK_NOTICE).toContain('NVIDIA Inception')
    expect(NVIDIA_INCEPTION_TRADEMARK_NOTICE).toContain('NVIDIA Corporation')
  })
})

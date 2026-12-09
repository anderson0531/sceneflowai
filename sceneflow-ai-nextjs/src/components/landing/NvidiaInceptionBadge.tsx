'use client'

import { cn } from '@/lib/utils'

export const NVIDIA_INCEPTION_URL = 'https://www.nvidia.com/en-us/startups/'
export const NVIDIA_LOGO_SRC = '/brand/nvidia-logo-horiz-wht.svg'
export const NVIDIA_INCEPTION_TRADEMARK_NOTICE =
  '© 2026 NVIDIA, the NVIDIA logo, and NVIDIA Inception are trademarks and/or registered trademarks of NVIDIA Corporation in the U.S. and other countries.'

interface NvidiaInceptionBadgeProps {
  /**
   * - `pill`: compact horizontal member pill (trust strip / gateway eyebrow)
   * - `footer`: refined standalone member badge for the footer trust bar
   */
  variant?: 'pill' | 'footer'
  className?: string
}

/**
 * Official NVIDIA Inception Program Member badge using the unmodified
 * dark-background NVIDIA partner SVG (`nvidia-logo-horiz-rgb-wht-no-reg-for-screen.svg`)
 * on a solid black surface with compliant clearspace.
 */
export function NvidiaInceptionBadge({
  variant = 'pill',
  className,
}: NvidiaInceptionBadgeProps) {
  if (variant === 'footer') {
    return (
      <a
        href={NVIDIA_INCEPTION_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="SceneFlow LLC — Member of the NVIDIA Inception Program"
        className={cn(
          'inline-flex items-center gap-3 rounded-xl border border-[#76b900]/45 bg-black px-4 py-2 transition-colors hover:border-[#76b900]/80',
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={NVIDIA_LOGO_SRC}
          alt="NVIDIA"
          width={92}
          height={32}
          className="h-7 w-auto shrink-0 select-none"
        />
        <span className="h-5 w-px bg-white/20 shrink-0" aria-hidden />
        <span className="flex flex-col text-left leading-tight">
          <span className="text-[11px] font-bold tracking-wide text-white">
            Inception Program
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#76b900]">
            Member
          </span>
        </span>
      </a>
    )
  }

  return (
    <a
      href={NVIDIA_INCEPTION_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="SceneFlow LLC — Member of the NVIDIA Inception Program"
      className={cn(
        'inline-flex items-center gap-2 rounded-lg border border-[#76b900]/45 bg-black px-2.5 py-1 text-xs font-medium text-white transition-colors hover:border-[#76b900]/80',
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={NVIDIA_LOGO_SRC}
        alt="NVIDIA"
        width={68}
        height={24}
        className="h-5 w-auto shrink-0 select-none"
      />
      <span className="h-3.5 w-px bg-white/20 shrink-0" aria-hidden />
      <span className="text-[11px] font-semibold text-white">
        Inception Program
      </span>
    </a>
  )
}

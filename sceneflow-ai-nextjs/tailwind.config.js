/** @type {import('tailwindcss').Config} */
module.exports = {
  // Use 'class' strategy for dark mode, allowing us to force it in the layout
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontSize: {
        // Fluid typography scale for responsive design
        'fluid-xs': 'clamp(0.75rem, 0.5vw + 0.625rem, 0.875rem)',
        'fluid-sm': 'clamp(0.875rem, 0.5vw + 0.75rem, 1rem)',
        'fluid-base': 'clamp(1rem, 0.5vw + 0.875rem, 1.125rem)',
        'fluid-lg': 'clamp(1.125rem, 1vw + 0.5rem, 1.25rem)',
        'fluid-xl': 'clamp(1.25rem, 1.5vw + 0.5rem, 1.5rem)',
        'fluid-2xl': 'clamp(1.5rem, 2vw + 0.5rem, 2rem)',
        'fluid-3xl': 'clamp(1.875rem, 2.5vw + 0.75rem, 2.5rem)',
        'fluid-4xl': 'clamp(2.25rem, 3vw + 1rem, 3rem)',
      },
      lineHeight: {
        'reading': '1.75',
        'comfortable': '1.7',
        'condensed': '1.4',
      },
      colors: {
        // Semantic Shadcn / Radix tokens (Cinema Obsidian dark surface scale)
        background: '#020617',            // slate-950
        foreground: '#F8FAFC',            // slate-50
        card: {
          DEFAULT: '#0F172A',             // slate-900
          foreground: '#F8FAFC',
        },
        popover: {
          DEFAULT: '#0F172A',             // slate-900
          foreground: '#F8FAFC',
        },
        primary: {
          DEFAULT: '#06B6D4',             // cyan-500
          foreground: '#020617',
        },
        secondary: {
          DEFAULT: '#1E293B',             // slate-800
          foreground: '#F1F5F9',
        },
        muted: {
          DEFAULT: '#1E293B',             // slate-800
          foreground: '#94A3B8',          // slate-400
        },
        accent: {
          DEFAULT: '#1E293B',             // slate-800
          foreground: '#F8FAFC',
        },
        destructive: {
          DEFAULT: '#DC2626',             // red-600
          foreground: '#FFFFFF',
        },
        border: '#334155',                // slate-700
        input: '#334155',                 // slate-700
        ring: '#06B6D4',                  // cyan-500

        // Back-compat intermediate grays referenced in legacy cards
        gray: {
          750: '#262F3F',
          850: '#172030',
        },

        // SceneFlow Dark Theme Palette (aligned to Cinema Obsidian slate scale)
        'sf-background': '#020617',        // slate-950 - Main application canvas
        'sf-surface': '#0F172A',          // slate-900 - Cards, panels, menus
        'sf-surface-dark': '#0B1120',     // Deep surface for controls/secondary buttons
        'sf-surface-light': '#1E293B',    // slate-800 - Hover states, secondary surfaces
        'sf-surface-elevated': '#1E293B', // Modals, drawers, elevated surfaces
        
        // Typography (High Contrast for WCAG AA)
        'sf-text-primary': '#F8FAFC',     // High emphasis - titles, key info
        'sf-text-secondary': '#94A3B8',   // Medium emphasis - body text
        'sf-text-disabled': '#64748B',    // Disabled states, placeholders
        
        // Borders and Dividers
        'sf-border': '#334155',           // slate-700 - Subtle borders, separators
        'sf-border-strong': '#475569',    // slate-600 - Stronger emphasis
        
        // Accent Colors (Brand Cyan / Indigo)
        'sf-primary': '#06B6D4',          // Cyan primary interactive accent
        'sf-primary-dark': '#0891B2',     // Darker cyan for hover states
        'sf-primary-light': '#22D3EE',    // Lighter cyan for highlights
        'sf-accent': '#6366F1',           // Indigo for batch agents & secondary accents
        'sf-accent-light': '#818CF8',     // Light indigo for subtle accents
        'sf-success': '#10B981',          // Emerald for ready / positive states

        // SFAI logo palette (landing / public surfaces — Phase 1)
        'sf-brand-cyan': '#00F2FF',
        'sf-brand-navy': '#050A18',
        'sf-brand-purple': '#1A0B2E',
        'sf-brand-gold': '#C9A227',
        
        // Control Elements
        'sf-control': '#1E293B',          // Input backgrounds
        'sf-control-hover': '#334155',    // Input hover states
        
        // Focus and Interactive States
        'sf-focus-ring': 'rgba(6, 182, 212, 0.55)',       // Cyan focus ring
        'sf-focus-ring-accent': 'rgba(99, 102, 241, 0.55)', // Indigo focus ring
      },
      // Subtle shadows for elevation-based design
      boxShadow: {
        'sf-subtle': '0 1px 3px rgba(0, 0, 0, 0.2)',
        'sf-elevated': '0 4px 14px rgba(0, 0, 0, 0.28)',
        'sf-modal': '0 8px 32px rgba(0, 0, 0, 0.45)',
      },
      // Background images for gradients and atmosphere
      backgroundImage: {
        // Primary CTA Gradient
        'sf-gradient': 'linear-gradient(90deg, #06B6D4 0%, #6366F1 100%)',
        // Subtle surface gradients
        'sf-surface-gradient': 'linear-gradient(180deg, #1E293B 0%, #0F172A 100%)',
        'sf-control-gradient': 'linear-gradient(180deg, #1E293B 0%, #0F172A 100%)',
        // Atmospheric radial gradient
        'sf-radial-atmosphere': 'radial-gradient(circle at center top, rgba(6, 182, 212, 0.06) 0%, rgba(2, 6, 23, 0) 60%)',
      },
      // Custom animations for cinematic experience
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fadeIn': 'fadeIn 0.5s ease-in-out forwards',
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'shimmer': 'shimmer 2s infinite',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
}


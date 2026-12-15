'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  Plus,
  FileText,
  Library,
  Briefcase,
  FolderKanban,
  GraduationCap,
  Clapperboard,
} from 'lucide-react'
import { openJitHelp } from '@/components/help/JitHelpDrawer'

export const STUDIO_INTENT_STORAGE_KEY = 'sceneflow-studio-intent'
export type StudioLaunchpadIntent = 'creator' | 'studio'

export interface DashboardQuickStartProps {
  onImportScript?: () => void
  defaultIntent?: StudioLaunchpadIntent
}

export function resolveQuickStartActionIds(intent: StudioLaunchpadIntent): readonly string[] {
  return intent === 'studio'
    ? (['producer-service', 'client-projects', 'new-project', 'studio-academy'] as const)
    : (['new-project', 'import-script', 'series-room', 'studio-academy'] as const)
}

export function DashboardQuickStart({
  onImportScript,
  defaultIntent = 'creator',
}: DashboardQuickStartProps = {}) {
  const t = useTranslations('dashboard.quickStart')
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback)
  const [intent, setIntent] = useState<StudioLaunchpadIntent>(defaultIntent)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STUDIO_INTENT_STORAGE_KEY)
      if (saved === 'creator' || saved === 'studio') {
        setIntent(saved)
      }
    } catch {
      // ignore storage access issues
    }
  }, [])

  const handleSelectIntent = (nextIntent: StudioLaunchpadIntent) => {
    setIntent(nextIntent)
    try {
      window.localStorage.setItem(STUDIO_INTENT_STORAGE_KEY, nextIntent)
    } catch {
      // ignore storage access issues
    }
  }

  const creatorActions = [
    {
      id: 'new-project',
      label: t('newBlueprintTitle'),
      description: t('newBlueprintDesc'),
      href: '/dashboard/studio/new-project',
      icon: Plus,
      accent: 'indigo',
      primary: true,
    },
    {
      id: 'import-script',
      label: t('importScriptTitle'),
      description: t('importScriptDesc'),
      onClick: onImportScript,
      href: onImportScript ? undefined : '/dashboard/studio/new-project?import=true',
      icon: FileText,
      accent: 'cyan',
      primary: false,
    },
    {
      id: 'series-room',
      label: t('seriesRoomTitle'),
      description: t('seriesRoomDesc'),
      href: '/dashboard/series',
      icon: Library,
      accent: 'purple',
      primary: false,
    },
    {
      id: 'studio-academy',
      label: t('academyTitle'),
      description: t('academyDesc'),
      onClick: () => openJitHelp({ tab: 'tutorial' }),
      href: undefined,
      icon: GraduationCap,
      accent: 'blue',
      primary: false,
    },
  ]

  const studioActions = [
    {
      id: 'producer-service',
      label: t('producerServiceTitle'),
      description: t('producerServiceDesc'),
      href: '/dashboard/settings/producer?onboarding=1',
      icon: Briefcase,
      accent: 'emerald',
      primary: true,
    },
    {
      id: 'client-projects',
      label: tr('clientProjectsTitle', 'Client Portal & Orders'),
      description: tr(
        'clientProjectsDesc',
        'Manage branded intake links, client reviews & white-label deliveries'
      ),
      href: '/dashboard/clients',
      icon: FolderKanban,
      accent: 'cyan',
      primary: false,
    },
    {
      id: 'new-project',
      label: tr('newClientBlueprintTitle', 'New Client Blueprint'),
      description: t('newBlueprintDesc'),
      href: '/dashboard/studio/new-project',
      icon: Plus,
      accent: 'indigo',
      primary: false,
    },
    {
      id: 'studio-academy',
      label: t('academyTitle'),
      description: t('academyDesc'),
      onClick: () => openJitHelp({ tab: 'tutorial' }),
      href: undefined,
      icon: GraduationCap,
      accent: 'blue',
      primary: false,
    },
  ]

  const actions = intent === 'studio' ? studioActions : creatorActions

  const renderCardContent = (action: (typeof actions)[number]) => {
    const Icon = action.icon
    const isEmeraldPrimary = action.primary && action.accent === 'emerald'
    return (
      <div
        className={`
          flex items-start gap-3 p-3.5 rounded-xl border transition-all h-full text-left group
          ${
            isEmeraldPrimary
              ? 'border-emerald-500/45 bg-gradient-to-br from-emerald-600/25 to-teal-600/15 hover:border-emerald-400/75'
              : action.primary
                ? 'border-indigo-500/40 bg-gradient-to-br from-indigo-600/25 to-purple-600/15 hover:border-indigo-400/70'
                : 'border-gray-700/60 bg-gray-900/50 hover:border-gray-600 hover:bg-gray-800/70'
          }
        `}
      >
        <div
          className={`
            w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors
            ${
              isEmeraldPrimary
                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/35'
                : action.primary
                  ? 'bg-indigo-500/25 text-indigo-300 border border-indigo-400/30'
                  : 'bg-gray-800 text-gray-300 group-hover:text-indigo-300 border border-gray-700/60'
            }
          `}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-white group-hover:text-indigo-200 transition-colors">
            {action.label}
          </div>
          <div className="text-xs text-gray-400 mt-0.5 leading-snug">
            {action.description}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="dashboard-quick-start"
      className="rounded-xl border border-gray-700/60 bg-gray-800/80 p-5 backdrop-blur-sm h-full flex flex-col justify-between shadow-lg"
    >
      <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">{t('title')}</h2>
          <p className="text-xs text-gray-400 mt-0.5">{t('subtitle')}</p>
        </div>

        {/* Role-Aware Intent Switcher: Creator vs White-Label Studio */}
        <div
          role="group"
          aria-label="Studio launchpad mode"
          className="inline-flex items-center rounded-lg border border-gray-700/80 bg-gray-950/80 p-0.5 text-[11px]"
        >
          <button
            type="button"
            data-testid="quickstart-mode-creator"
            aria-pressed={intent === 'creator'}
            onClick={() => handleSelectIntent('creator')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
              intent === 'creator'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <Clapperboard className="h-3 w-3 shrink-0" />
            <span>{tr('creatorMode', 'Creator')}</span>
          </button>
          <button
            type="button"
            data-testid="quickstart-mode-studio"
            aria-pressed={intent === 'studio'}
            onClick={() => handleSelectIntent('studio')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
              intent === 'studio'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            <Briefcase className="h-3 w-3 shrink-0" />
            <span>{tr('studioMode', 'White-Label')}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
        {actions.map((action) => {
          if (action.onClick) {
            return (
              <button
                key={action.id}
                type="button"
                onClick={action.onClick}
                className="w-full h-full text-left"
              >
                {renderCardContent(action)}
              </button>
            )
          }
          return (
            <Link key={action.id} href={action.href || '/dashboard'} className="block h-full">
              {renderCardContent(action)}
            </Link>
          )
        })}
      </div>
    </div>
  )
}

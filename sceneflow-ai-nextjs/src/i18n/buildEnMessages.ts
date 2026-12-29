/**
 * Canonical English landing messages — source of truth for MT pipeline.
 * Config files remain for IDs/structure; display strings live here for i18n.
 */
import { LEGAL_FOOTER_ADDRESS } from '@/config/legal/legalCopy'
// Namespaces authored directly as JSON rather than as TypeScript copy modules.
// Before this existed, they lived only in messages/en.json, so running
// `npm run i18n:build-en` silently deleted them.
import JSON_MAINTAINED_COPY from '@/config/landing/jsonMaintainedCopy.json'
import {
  AUDIENCE_PATHS,
  AUDIENCE_PATH_MODES,
  FINAL_CTA_COPY,
  HERO_COPY,
  HERO_PIPELINE_STEPS,
  HERO_VALUE_CHIPS,
  HOW_IT_WORKS_HEADER,
  MOR_FOOTER_LINE,
  NOTIFY_COPY,
  ONE_TAKE_PIPELINE,
  SLOT_MACHINE_HEADER,
  VP_STRIP_PILLS,
  WHY_SCENEFLOW,
} from '@/config/landing/valuePropCopy'
import { TOOL_STACK_COPY } from '@/config/landing/toolStackCopy'
import {
  BEAT_FIRST_CARD,
  SCREENING_ROOM_COPY,
  WORKFLOW_PHASES,
} from '@/config/landing/workflowPhaseCopy'
import {
  HERO_VIDEO_LANGUAGE_PROMPT,
  HERO_VIDEO_LOCALES,
  HERO_VIDEO_MULTILANG_HINT,
} from '@/config/landing/heroVideoLocales'
import {
  USE_CASE_PERSONAS,
} from '@/config/landing/useCasePersonasCopy'
import { INFRASTRUCTURE_COPY } from '@/config/landing/infrastructureCopy'
import { ENGINEERING_TRUST_COPY } from '@/config/landing/engineeringTrustCopy'
import { TWO_MODES_COPY } from '@/config/landing/twoModesCopy'
import { DIRECT_CONTROL_COPY } from '@/config/landing/directControlCopy'
import { PUBLISH_CUT_COPY } from '@/config/landing/publishCutCopy'
import { TRUST_SAFEGUARD_COPY } from '@/config/landing/trustSafeguardCopy'
import { EXTENDED_SCENES_COPY } from '@/config/landing/extendedScenesCopy'
import { CORE_CAPABILITIES_COPY } from '@/config/landing/coreCapabilitiesCopy'
import { CREATIVE_RANGE_COPY } from '@/config/landing/creativeRangeCopy'
import { PRODUCTION_SHOWCASE_COPY } from '@/config/landing/productionShowcaseCopy'
import { EXIT_INTENT_COPY } from '@/config/landing/exitIntentCopy'
import {
  buildFeatureStoryboardMessageItems,
  FEATURE_CHAPTERS,
  FEATURE_STORYBOARD_SECTION,
  FEATURE_STORYBOARD_UI,
} from '@/config/landing/featureStoryboardCopy'
import { PRICING_LANDING_COPY } from '@/config/landing/pricingLandingCopy'
import { PRE_VIS_ENGINE_COPY } from '@/config/landing/preVisEngineCopy'
import { FOR_FILMMAKERS_COPY } from '@/config/landing/forFilmmakersCopy'
import { IMAGINE_POSSIBILITIES_COPY } from '@/config/landing/exampleTrailerScripts'
import { LANDING_SECTION_COLLAPSE_COPY } from '@/config/landing/landingSectionCollapseCopy'
import { WORLD_CLASS_LANDING_COPY } from '@/config/landing/worldClassLandingCopy'
import {
  SIMPLE_WALKTHROUGH_HEADER,
  SIMPLE_WALKTHROUGH_STEPS,
  SIMPLE_WALKTHROUGH_UI,
} from '@/config/landing/simpleWalkthroughCopy'
import {
  AUDIENCE_SOLUTIONS_COPY,
  BLUEPRINT_SPOTLIGHT_COPY,
  CREATOR_AUTOMATION_SPOTLIGHT_COPY,
  DESKTOP_STUDIO_SPOTLIGHT_COPY,
  FOUNDER_SECTION_COPY,
  HERO_EXTRAS_COPY,
  HOST_AVATAR_SPOTLIGHT_COPY,
  HOW_IT_WORKS_SIMPLE_COPY,
  IMMERSIVE_TOUR_COPY,
  INDIE_MONETIZATION_COPY,
  KEY_FEATURES_EXTRAS_COPY,
  LANDING_ACTS_COPY,
  LONGFORM_ORCHESTRATION_COPY,
  MONETIZE_HUB_COPY,
  NAV_EXTRAS_COPY,
  PERSPECTIVE_ANCHOR_COPY,
  PRICING_EXTRAS_COPY,
  PRODUCTION_EXAMPLES_EXTRAS_COPY,
  PROOF_WALKTHROUGH_COPY,
  SCENE_PRODUCTION_LINE_COPY,
  SOLUTION_PAGES_COPY,
  TRUST_EXTRAS_COPY,
  VIDEO_SERVICES_EXTRAS_COPY,
} from '@/config/landing/landingSectionsI18nCopy'
import { getLandingPlans } from '@/lib/billing/tierCatalog'

export function buildEnMessages() {
  const { explorer: explorerPlan, subscriptions: subscriptionPlans } = getLandingPlans()

  return {
    ...JSON_MAINTAINED_COPY,
    metadata: {
      title: 'SceneFlow Studio — AI Film & White-Label Video Production OS',
      description:
        'SceneFlow is an AI film and video production studio engineered for long-form continuity—used by Creators to produce films, series, and podcasts, and by White-Label Video Service Providers to deliver branded client productions in 70+ languages.',
    },
    nav: {
      ...NAV_EXTRAS_COPY,
      overview: 'Overview',
      videoServices: 'White-Label Studios',
      whiteLabelStudios: 'White-Label Studios',
      mobileApp: 'Mobile App',
      studioTour: 'Studio Tour',
      plansPricing: 'Credit Pricing',
      creditPricing: 'Credit Pricing',
      productionExamples: 'Examples',
      keyFeatures: 'Features',
      trustSafety: 'Trust & Safety',
      signIn: 'Sign In',
      startProject: 'Start a Project',
      dashboard: 'Dashboard',
      adminPanel: 'Admin Panel',
      signOut: 'Sign Out',
      goToDashboard: 'Go to Dashboard',
      userFallback: 'User',
      searchLanguages: 'Search languages...',
      noLanguagesFound: 'No languages found',
      primaryNavigation: 'Primary navigation',
      openMenu: 'Open menu',
      closeMenu: 'Close menu',
      requestAccess: 'Request Access',
    },
    floatingNav: {
      whoItsFor: 'Paths',
      superpowers: 'Superpowers',
      videoServices: 'Business',
      mobileApp: 'Mobile App',
      productionExamples: 'Examples',
      studioTour: 'Tour',
      twoModes: 'One Pipeline',
      directControl: 'Direct',
      productionAgent: 'Build',
      publishCut: 'Publish',
      studioAcademy: 'Academy',
      keyFeatures: 'Key Features',
      audienceResonance: 'Audience Resonance',
      preVisEngine: 'Pre-Vis Engine',
      trustSafety: 'Trust & Safety',
      pricing: 'Pricing',
    },
    studioLanding: WORLD_CLASS_LANDING_COPY,
    imaginePossibilities: {
      headline: IMAGINE_POSSIBILITIES_COPY.headline,
      subheadline: IMAGINE_POSSIBILITIES_COPY.subheadline,
      categoriesAriaLabel: IMAGINE_POSSIBILITIES_COPY.categoriesAriaLabel,
      categories: { ...IMAGINE_POSSIBILITIES_COPY.categories },
    },
    hero: {
      ...HERO_COPY,
      chips: HERO_VALUE_CHIPS.map((chip) => ({ label: chip.label, detail: chip.detail })),
      pipelineSteps: [...HERO_PIPELINE_STEPS],
      languagePrompt: HERO_VIDEO_LANGUAGE_PROMPT,
      multilangHint: HERO_VIDEO_MULTILANG_HINT,
      playWithNarration: 'Play with narration',
      tapToHear: 'Tap to hear',
      fullscreen: 'Fullscreen',
      pauseBackgroundVideo: 'Pause background video',
      playBackgroundVideo: 'Play background video',
      heroVideoLanguages: Object.fromEntries(
        HERO_VIDEO_LOCALES.map((l) => [l.id, { label: l.label, nativeLabel: l.nativeLabel }])
      ),
      soon: 'Soon',
      languageSelectTooltip: 'Language ({language})',
      inSceneSync: 'In-Scene Sync',
      requestPreLaunchAccess: 'Request Pre-Launch Access',
      videoLanguageCount: '{count, plural, =1 {# language} other {# languages}}',
      ...HERO_EXTRAS_COPY,
    },
    landingActs: LANDING_ACTS_COPY,
    longformOrchestration: LONGFORM_ORCHESTRATION_COPY,
    audienceSolutions: AUDIENCE_SOLUTIONS_COPY,
    desktopStudioSpotlight: DESKTOP_STUDIO_SPOTLIGHT_COPY,
    hostAvatarSpotlight: HOST_AVATAR_SPOTLIGHT_COPY,
    creatorAutomationSpotlight: CREATOR_AUTOMATION_SPOTLIGHT_COPY,
    solutionPages: SOLUTION_PAGES_COPY,
    perspectiveAnchor: PERSPECTIVE_ANCHOR_COPY,
    proofWalkthrough: PROOF_WALKTHROUGH_COPY,
    howItWorksSimple: HOW_IT_WORKS_SIMPLE_COPY,
    productionExamplesExtras: PRODUCTION_EXAMPLES_EXTRAS_COPY,
    blueprintSpotlight: BLUEPRINT_SPOTLIGHT_COPY,
    sceneProductionLine: SCENE_PRODUCTION_LINE_COPY,
    keyFeaturesExtras: KEY_FEATURES_EXTRAS_COPY,
    monetizeHub: MONETIZE_HUB_COPY,
    indieMonetization: INDIE_MONETIZATION_COPY,
    videoServicesExtras: VIDEO_SERVICES_EXTRAS_COPY,
    immersiveTour: IMMERSIVE_TOUR_COPY,
    pricingExtras: PRICING_EXTRAS_COPY,
    trustExtras: TRUST_EXTRAS_COPY,
    founderSection: FOUNDER_SECTION_COPY,
    twoModes: TWO_MODES_COPY,
    directControl: DIRECT_CONTROL_COPY,
    publishCut: PUBLISH_CUT_COPY,
    infrastructure: {
      ...INFRASTRUCTURE_COPY,
      badges: { ...INFRASTRUCTURE_COPY.badges },
    },
    valueProp: {
      pills: VP_STRIP_PILLS.map((p) => ({ label: p.label, detail: p.detail })),
    },
    audiencePaths: {
      prompt: 'Who are you? Pick your path',
      showDetails: 'Show details',
      hideDetails: 'Hide details',
      seeExamples: 'See examples',
      examplesFor: 'Examples for {label}:',
      andMore: ', and more.',
      expandImage: 'Expand image',
      closePreview: 'Close preview',
      playNarration: 'Play narration',
      pauseNarration: 'Pause narration',
      narrationComingSoon: 'Narration coming soon',
      hearStory: 'Hear the Story',
      pauseStory: 'Pause story',
      storyComingSoon: 'Story coming soon',
      modes: AUDIENCE_PATH_MODES,
      paths: AUDIENCE_PATHS.map((p) => {
        const persona = USE_CASE_PERSONAS[p.id as keyof typeof USE_CASE_PERSONAS]
        return {
          id: p.id,
          hash: p.hash,
          icon: p.icon,
          label: p.label,
          outcome: p.outcome,
          narrative: p.narrative,
          useCases: [...p.useCases],
          example: {
            challengeTitle: persona.challenge.title,
            challengeDescription: persona.challenge.description,
            solutionTitle: persona.solution.title,
            solutionDescription: persona.solution.description,
            win: persona.win,
          },
        }
      }),
    },
    whySceneFlow: {
      ...WHY_SCENEFLOW,
      themHeader: 'Typical clip-generation tools',
      usHeader: 'SceneFlow bundles',
    },
    beatFirstPipeline: {
      ...ONE_TAKE_PIPELINE,
      footerLine: 'Fewer slot-machine regenerations — approve visuals before final video spend',
    },
    trustSafeguard: TRUST_SAFEGUARD_COPY,
    extendedScenes: EXTENDED_SCENES_COPY,
    creativeRange: CREATIVE_RANGE_COPY,
    toolStack: TOOL_STACK_COPY,
    comparison: {
      ...SLOT_MACHINE_HEADER,
      caption:
        'One studio replaces fragmented prompt tools, manual edits, and multi-platform handoffs',
      imageAlt:
        'Traditional production overhead vs SceneFlow automated studio — faster concept to publish-ready video',
    },
    howItWorks: {
      ...HOW_IT_WORKS_HEADER,
      optionalBadge: 'Optional',
      optionalSuffix: ' (optional)',
      readyTitle: 'Ready to test the full pipeline?',
      explorerCta: 'Start with Explorer — $9',
      phases: WORKFLOW_PHASES.map((p) => ({
        id: p.id,
        stepLabel: p.stepLabel,
        subtitle: p.subtitle,
        description: p.description,
        keySteps: [...p.keySteps],
        keyFeatures: [...p.keyFeatures],
        optional: p.optional ?? false,
      })),
    },
    simpleWalkthrough: {
      ...SIMPLE_WALKTHROUGH_HEADER,
      steps: SIMPLE_WALKTHROUGH_STEPS.map((step) => ({
        id: step.id,
        stepLabel: step.stepLabel,
        shortDescription: step.shortDescription,
        detailedDescription: step.detailedDescription,
        media: step.media,
        ...(step.subPoints ? { subPoints: [...step.subPoints] } : {}),
        ...(step.screenshotSlot ? { screenshotSlot: step.screenshotSlot } : {}),
      })),
      ui: SIMPLE_WALKTHROUGH_UI,
    },
    productionShowcase: PRODUCTION_SHOWCASE_COPY,
    platformWalkthrough: {
      badge: 'Under the hood',
      title: 'Detailed Platform Walkthrough',
      subtitle:
        'Expand for guided clips on series planning, reference continuity, production depth, Screening Room, and trust & safety — for technical reviewers and deeper dives.',
      subheading: FEATURE_STORYBOARD_SECTION.subheading,
      chapterHint: FEATURE_STORYBOARD_SECTION.chapterHint,
      expandChapter: FEATURE_STORYBOARD_SECTION.expandChapter,
      collapseChapter: FEATURE_STORYBOARD_SECTION.collapseChapter,
      underTheHoodLabel: FEATURE_STORYBOARD_SECTION.underTheHood,
      chapters: FEATURE_CHAPTERS.map((chapter) => ({
        id: chapter.id,
        label: chapter.label,
        defaultExpanded: chapter.defaultExpanded,
      })),
      close: 'Close',
      viewDetails: 'View Details',
      beatFirst: BEAT_FIRST_CARD,
      screeningRoom: SCREENING_ROOM_COPY,
      ui: FEATURE_STORYBOARD_UI,
      items: buildFeatureStoryboardMessageItems().map((item) => ({
        id: String(item.id),
        title: item.title,
        description: item.description,
        keyFeatures: [...item.keyFeatures],
        screenshotSlot: item.screenshotSlot,
        videoSlot: item.videoSlot,
        ...(item.underTheHood
          ? {
              underTheHood: {
                title: item.underTheHood.title,
                body: item.underTheHood.body,
                bullets: [...item.underTheHood.bullets],
              },
            }
          : {}),
      })),
    },
    engineeringTrust: ENGINEERING_TRUST_COPY,
    coreCapabilities: CORE_CAPABILITIES_COPY,
    preVisEngine: PRE_VIS_ENGINE_COPY,
    exitIntent: EXIT_INTENT_COPY,
    pricing: {
      ...PRICING_LANDING_COPY,
      plans: {
        explorer: {
          name: explorerPlan.name,
          description: explorerPlan.description,
          features: [...explorerPlan.features],
        },
        subscriptions: subscriptionPlans.map((plan) => ({
          id: plan.id,
          name: plan.name,
          description: plan.description,
          features: [...plan.features],
        })),
      },
    },
    landingSections: LANDING_SECTION_COLLAPSE_COPY,
    notify: NOTIFY_COPY,
    forFilmmakers: FOR_FILMMAKERS_COPY,
    finalCta: FINAL_CTA_COPY,
    footer: {
      description:
        'End-to-end automated video production — from concept to publish-ready master. One guided studio: Series Room → Blueprint Room → Production Stage → Screening Room.',
      product: 'Product',
      resources: 'Resources',
      legal: 'Trust & Safety',
      links: {
        features: 'Features',
        pricing: 'Pricing',
        howItWorks: 'How It Works',
        gettingStarted: 'Getting Started',
        privacy: 'Privacy Policy',
        terms: 'Terms of Service',
        trustSafety: 'Trust & Safety',
        refunds: 'Refund Policy',
        contact: 'Contact Us',
      },
      tagline: 'Made with ❤️ for creators',
      taglineSub: 'From Idea to Published Video',
      securePayments: 'Secure payments processed by Whop, our Merchant of Record',
      morLine: MOR_FOOTER_LINE,
      copyright: '© 2026 SceneFlow Studio. All rights reserved.',
      address: LEGAL_FOOTER_ADDRESS,
      poweredBy: 'Google-powered intelligence · Orchestrated on Google Cloud',
    },
    floatingCta: {
      seePricing: 'See Pricing',
      tryNine: 'Try $9',
      tryForNine: 'Try for $9',
      requestAccess: 'Request Access',
      requestPreLaunchAccess: 'Request Pre-Launch Access',
      dismiss: 'Dismiss',
    },
    common: {
      watermark: 'SceneFlow Studio',
      pause: 'Pause',
      play: 'Play',
      mute: 'Mute',
      unmute: 'Unmute',
      expandVideo: 'Expand Video',
    },
  }
}

export type LandingMessages = ReturnType<typeof buildEnMessages>

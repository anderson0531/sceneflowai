'use client';

import { usePathname } from 'next/navigation';
import { GlobalSidebarUnified } from '@/components/layout/GlobalSidebarUnified';
import { MobileAppGate } from '@/components/layout/MobileAppGate';
import { PageTranslateControl } from '@/components/i18n/PageTranslateControl';
import { JitHelpDrawer } from '@/components/help/JitHelpDrawer';
import { ReportGenerationErrorDialogHost } from '@/components/vision/ReportGenerationErrorDialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { isPublicRoute } from '@/constants/publicRoutes';
import { allowsGoogleTranslate } from '@/config/i18n/gtSurfaces';

interface ConditionalLayoutProps {
  children: React.ReactNode;
}

export function ConditionalLayout({ children }: ConditionalLayoutProps) {
  const pathname = usePathname();

  /**
   * Opt-in browser translation, and only where the route map permits it.
   * `PageTranslateControl` renders nothing on a route that is not marked `gt`,
   * so mounting it here cannot leak the widget into a studio — see
   * src/config/i18n/gtSurfaces.ts for why that matters.
   *
   * `/blueprint/share/*` renders its own native single language selector
   * (`BlueprintShareLanguageControls` + `useContentTranslation` + JIT TTS) in
   * the page header, so skip the floating widget there to avoid duplicate
   * language selectors.
   */
  const hasNativeShareLanguageControl = Boolean(pathname?.startsWith('/blueprint/share'));
  const translateControl =
    allowsGoogleTranslate(pathname ?? '/') && !hasNativeShareLanguageControl ? (
      <div className="pointer-events-none fixed bottom-4 end-4 z-[110] flex justify-end">
        <div className="pointer-events-auto rounded-xl bg-slate-900/80 p-1.5 shadow-lg backdrop-blur">
          <PageTranslateControl />
        </div>
      </div>
    ) : null;

  // Render without sidebar for public routes (landing, legal, collaboration pages)
  // These are fully accessible on mobile
  if (isPublicRoute(pathname)) {
    return (
      <>
        {children}
        {translateControl}
      </>
    );
  }

  // Phones get the companion. Wider screens keep the studio sidebar.
  return (
    <TooltipProvider delayDuration={200}>
      <MobileAppGate translateControl={translateControl}>
        <GlobalSidebarUnified>
          {children}
        </GlobalSidebarUnified>
        <JitHelpDrawer />
      </MobileAppGate>
      <ReportGenerationErrorDialogHost />
    </TooltipProvider>
  );
}

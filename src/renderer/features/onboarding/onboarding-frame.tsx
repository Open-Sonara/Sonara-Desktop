import type { ReactNode } from "react";
import { SonaraMark } from "@/components/logo";
import { useAppState } from "@/desktop/app-state";

/** The full-window frame for choosing a server and signing in: a draggable title strip, the mark, a centred card. */
export function OnboardingFrame({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { state } = useAppState();
  return (
    <div className="flex h-full flex-col bg-app">
      <div className="app-drag h-12 shrink-0" />
      <main className="flex flex-1 justify-center overflow-y-auto px-4 pb-10">
        <div className="w-full max-w-[420px] pt-[6vh]">
          <div className="mb-8 flex items-center gap-2.5">
            <SonaraMark className="size-9" />
            <span className="text-xl font-semibold tracking-tight">Sonara</span>
          </div>
          {children}
          <footer className="mt-10 text-xs text-muted">
            {footer}
            {state && (
              <p className="mt-2">
                Sonara for {state.platformName} {state.appVersion}
              </p>
            )}
          </footer>
        </div>
      </main>
    </div>
  );
}

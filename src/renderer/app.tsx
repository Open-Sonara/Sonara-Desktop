import { QueryCache, QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import { Tooltip } from "radix-ui";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { SonaraMark } from "@/components/logo";
import { AppStateProvider, useAppState } from "@/desktop/app-state";
import { desktop } from "@/desktop/api";
import { ServersScreen } from "@/features/onboarding/servers-screen";
import { SignInScreen } from "@/features/onboarding/sign-in-screen";
import { PlayerShell } from "@/features/shell/player-shell";
import { isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import { AuthProvider, isOfflineError, useAuth } from "@/lib/auth/auth-provider";
import { navigate, splitPath, useLocation } from "@/router";

// Switching back to the app from another window counts as coming back (the page never becomes hidden then, which is
// all the query library watches by itself): lists that refresh on focus (a playlist, lyrics) pick up changes made
// elsewhere, on the website say.
focusManager.setEventListener((setFocused) => {
  const onFocus = () => setFocused(true);
  const onBlur = () => setFocused(false);
  const onVisibility = () => setFocused(document.visibilityState === "visible");
  window.addEventListener("focus", onFocus);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("visibilitychange", onVisibility);
  };
});

function createQueryClient(): QueryClient {
  const client = new QueryClient({
    queryCache: new QueryCache({
      // The server went away while the app is open: ask who's signed in, which says so (and notices when it's back).
      onError: (error) => {
        const me = client.getQueryState(queryKeys.me);
        if (isOfflineError(error) && me?.data && !me.error && me.fetchStatus === "idle") void client.refetchQueries({ queryKey: queryKeys.me, exact: true });
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        retry: (count, error) => !(isApiError(error) && error.status < 500) && count < 2,
      },
    },
  });
  return client;
}

function Splash() {
  return (
    <div className="grid h-full place-items-center bg-app">
      <div className="app-drag fixed inset-x-0 top-0 h-12" />
      <SonaraMark className="size-12 animate-pulse" />
    </div>
  );
}

/** Signed in: the player, or sign-in again when the session turned out to be over. */
function SignedIn() {
  const { user, offline } = useAuth();
  if (user === null) return <SignInScreen />;
  if (user === undefined && !offline) return <Splash />;
  return <PlayerShell />;
}

/** Which screen the window shows: choose a server, sign in, or the player. */
function Gate() {
  const { state } = useAppState();
  const { pathname } = splitPath(useLocation());

  // The tray menu's "Change server…" and `sonara://` links ask for the server list.
  useEffect(() => desktop().onNavigate((route) => navigate(route)), []);

  if (!state) return <Splash />;
  if (!state.server || pathname === "/servers") return <ServersScreen />;
  if (!state.signedIn) return <SignInScreen />;
  return (
    <AuthProvider>
      <SignedIn />
    </AuthProvider>
  );
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <Tooltip.Provider delayDuration={500}>
        <AppStateProvider>
          <Gate />
        </AppStateProvider>
        <Toaster theme="dark" position="bottom-center" offset={110} toastOptions={{ className: "!bg-active !text-fg !border-line" }} />
      </Tooltip.Provider>
    </QueryClientProvider>
  );
}

/**
 * The desktop player's sign-in state, with the same `useAuth()` shape as the web app's provider (the shared audio
 * engine reads `preferences` from it). The session itself lives in the main process: it adds the token to every API
 * call and picks up new ones from sign-in responses, so this provider only asks `GET /auth/me` who is signed in.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { authApi } from "@/lib/api/endpoints";
import { setUnauthorizedHandler } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { MeResponse, Preferences, SessionResponse, User } from "@/lib/api/types";
import { desktop } from "@/desktop/api";
import { usePlayerStore } from "@/stores/player-store";

interface AuthContextValue {
  /** `undefined` while loading, `null` when signed out. */
  user: User | null | undefined;
  preferences: Preferences | null;
  applySession: (session: SessionResponse | MeResponse) => void;
  applyPreferences: (preferences: Preferences) => void;
  applyUser: (user: User) => void;
  signOut: () => Promise<void>;
  features: NonNullable<MeResponse["features"]> | null;
  /** Error from GET /auth/me other than 401 (the server can't be reached: the player works from downloads). */
  meError: unknown;
  /** The server can't be reached right now. */
  offline: boolean;
  refetchMe: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function isOfflineError(error: unknown): boolean {
  return isApiError(error) && (error.code === "offline" || error.status === 502 || error.status === 504);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery<MeResponse | null>({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return await authApi.me();
      } catch (error) {
        if (isApiError(error) && error.status === 401) return null;
        throw error;
      }
    },
    retry: (count, error) => isOfflineError(error) && count < 1,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  // A session that ends mid-use (revoked, expired) sends the person back to sign in.
  useEffect(() => setUnauthorizedHandler(() => queryClient.setQueryData(queryKeys.me, null)), [queryClient]);

  const applySession = useCallback(
    (session: SessionResponse | MeResponse) => {
      queryClient.setQueryData<MeResponse>(queryKeys.me, {
        user: session.user,
        preferences: session.preferences,
        csrf_token: session.csrf_token,
        session: session.session,
        features: session.features,
      } as MeResponse);
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    usePlayerStore.getState().pause();
    try {
      await authApi.logout();
    } catch {
      // Signed out on this computer either way.
    }
    await desktop().signOut();
    usePlayerStore.getState().reset();
    queryClient.clear();
    queryClient.setQueryData(queryKeys.me, null);
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: me.isPending ? undefined : (me.data?.user ?? (me.error ? undefined : null)),
      preferences: me.data?.preferences ?? null,
      applySession,
      applyPreferences: (preferences) =>
        queryClient.setQueryData<MeResponse | null>(queryKeys.me, (old) => (old ? { ...old, preferences } : old)),
      applyUser: (user) => queryClient.setQueryData<MeResponse | null>(queryKeys.me, (old) => (old ? { ...old, user } : old)),
      signOut,
      features: me.data?.features ?? null,
      meError: me.error,
      offline: isOfflineError(me.error),
      refetchMe: () => void me.refetch(),
    }),
    [me, applySession, signOut, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

/** The signed-in user; only call inside the signed-in player. */
export function useCurrentUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error("useCurrentUser called without a signed-in user");
  return user;
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { downloadsApi, subscriptionsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import type { Download, SubscriptionEntry } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { hasPermission } from "@/lib/auth/permissions";
import { ACTIVE_DOWNLOADS } from "./pending-songs";

/** How often an open playlist checks for changes: every few seconds while songs are on their way into it, otherwise every 10. */
export const BUSY_REFRESH_MS = 4000;
export const IDLE_REFRESH_MS = 10_000;

/**
 * What's on its way into a playlist: downloads started into it, and (for a subscription's playlist) where its missing
 * songs stand. `busy` while something is downloading. When a download or a subscription's song is done, the playlist
 * reloads at once, so the song shows up without leaving the page.
 */
export function usePlaylistProgress(id: string, kind: string | undefined): { downloads: Download[]; subscriptionEntries: SubscriptionEntry[]; busy: boolean } {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const downloads = useQuery({
    queryKey: ["downloads", "active"],
    queryFn: () => downloadsApi.list(ACTIVE_DOWNLOADS),
    enabled: hasPermission(user, "acquisition.request"),
    refetchInterval: (q) => (q.state.data?.items.some((d) => d.target_playlist_id === id) ? BUSY_REFRESH_MS : IDLE_REFRESH_MS),
    refetchOnWindowFocus: "always",
    retry: false,
  });
  const subscriptions = useQuery({ queryKey: ["subscriptions", "list"], queryFn: subscriptionsApi.list, enabled: kind === "source_managed", staleTime: 5 * 60_000, retry: false });
  const subscription = subscriptions.data?.items.find((s) => s.playlist_id === id) ?? null;
  const subscriptionEntries = useQuery({
    queryKey: ["subscriptions", subscription?.id ?? null, "entries"],
    queryFn: () => subscriptionsApi.entries(subscription!.id),
    enabled: subscription !== null,
    refetchInterval: (q) => (q.state.data?.items.some((e) => e.status === "acquiring" || e.status === "pending") ? BUSY_REFRESH_MS : IDLE_REFRESH_MS),
    refetchOnWindowFocus: "always",
    retry: false,
  });

  const here = useMemo(() => (downloads.data?.items ?? []).filter((d) => d.target_playlist_id === id), [downloads.data, id]);
  const entries = useMemo(() => subscriptionEntries.data?.items ?? [], [subscriptionEntries.data]);
  const underway = useMemo(
    () => [...here.filter((d) => d.state !== "awaiting_approval").map((d) => d.id), ...entries.filter((e) => e.status === "acquiring" || e.status === "pending").map((e) => e.id)],
    [here, entries],
  );

  // Something that was on its way and no longer is has finished (or failed): reload the playlist now.
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    const now = new Set(underway);
    const done = [...seen.current].some((key) => !now.has(key));
    seen.current = now;
    if (done) void queryClient.invalidateQueries({ queryKey: queryKeys.playlist(id) });
  }, [underway, id, queryClient]);

  return { downloads: here, subscriptionEntries: entries, busy: underway.length > 0 };
}

import { useEffect } from "react";
import { collectionTracks } from "@/features/library/collections";
import type { ApiTrack } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { collectionKey, type OfflineKind } from "@/lib/offline/bookkeeping";
import { downloadableIds, saveForOffline, useDownloads } from "./use-offline";

/** Whether a downloaded collection no longer holds the songs it should (some were added, removed or moved). */
export function outOfStep(downloaded: readonly string[], wanted: readonly string[]): boolean {
  return downloaded.length !== wanted.length || downloaded.some((id, i) => id !== wanted[i]);
}

/**
 * A downloaded playlist or Liked Songs follows its songs: when the page shows songs the download doesn't have (or no
 * longer has), it's synced at once (new songs download, removed ones go). `tracks` is null until the whole list is
 * loaded.
 */
export function useKeepDownloadInStep(kind: OfflineKind, id: string | null, name: string, artworkUrl: string | null, tracks: ApiTrack[] | null): void {
  const { user, offline } = useAuth();
  const key = collectionKey(kind, id);
  const downloaded = useDownloads((s) => s.state?.collections.find((c) => c.key === key)?.trackIds ?? null);
  const busy = useDownloads((s) => Boolean(s.state?.progress[key]));
  useEffect(() => {
    if (!downloaded || !tracks || !user || offline || busy) return;
    if (!outOfStep(downloaded, downloadableIds(tracks))) return;
    saveForOffline({ kind, id, name, artworkUrl, tracks }, user, { quiet: true });
  }, [downloaded, tracks, user, offline, busy, kind, id, name, artworkUrl]);
}

/** How often every downloaded playlist and Liked Songs is checked for new songs while the app runs. */
const CHECK_MS = 10 * 60_000;

/**
 * Downloaded playlists and Liked Songs keep up while their pages aren't open: checked a little after the app starts
 * and every 10 minutes. Mounted once in the player.
 */
export function DownloadsInStep() {
  const { user, offline } = useAuth();
  useEffect(() => {
    if (!user || offline) return;
    let stopped = false;
    const check = async () => {
      const state = useDownloads.getState().state;
      for (const collection of state?.collections ?? []) {
        if (stopped) return;
        if ((collection.kind !== "playlist" && collection.kind !== "liked") || state?.progress[collection.key]) continue;
        try {
          const tracks = await collectionTracks(collection.kind, collection.id);
          if (outOfStep(collection.trackIds, downloadableIds(tracks))) {
            saveForOffline({ kind: collection.kind, id: collection.id, name: collection.name, artworkUrl: collection.artworkUrl, tracks }, user, { quiet: true });
          }
        } catch {
          // The playlist may be gone or unreachable now; its download stays as it is.
        }
      }
    };
    const first = window.setTimeout(() => void check(), 30_000);
    const timer = window.setInterval(() => void check(), CHECK_MS);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [user, offline]);
  return null;
}

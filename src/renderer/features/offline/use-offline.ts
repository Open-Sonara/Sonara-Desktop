import { useEffect } from "react";
import { create } from "zustand";
import { toast } from "sonner";
import { desktop, type OfflineState } from "@/desktop/api";
import { collectionKey, DEFAULT_OFFLINE_QUALITY, type OfflineKind, type OfflineQuality } from "@/lib/offline/bookkeeping";
import type { ApiTrack, User } from "@/lib/api/types";
import { preparePlayback } from "@/lib/library/track-mapping";
import { useAuth } from "@/lib/auth/auth-provider";
import { usePlaybackSettings } from "@/stores/playback-settings-store";
import { safeStorage } from "@/lib/utils/safe-storage";

const QUALITY_KEY = "sonara.desktop.offline-quality";

interface OfflineStoreState {
  state: OfflineState | null;
  quality: OfflineQuality;
  setState: (state: OfflineState) => void;
  setQuality: (quality: OfflineQuality) => void;
}

function readQuality(): OfflineQuality {
  const value = safeStorage.getItem(QUALITY_KEY);
  return value === "data_saver" || value === "standard" || value === "high" || value === "original" ? value : DEFAULT_OFFLINE_QUALITY;
}

/** Downloads on this computer, as the main process keeps them. */
export const useDownloads = create<OfflineStoreState>()((set) => ({
  state: null,
  quality: readQuality(),
  setState: (state) => set({ state }),
  setQuality: (quality) => {
    safeStorage.setItem(QUALITY_KEY, quality);
    set({ quality });
  },
}));

/** Keeps the downloads state current (mounted once in the player). */
export function useDownloadsSync(): void {
  useEffect(() => {
    let alive = true;
    const unsubscribe = desktop().offline.onChanged((state) => {
      if (alive) useDownloads.getState().setState(state);
    });
    desktop()
      .offline.state()
      .then((state) => alive && useDownloads.getState().setState(state))
      .catch(() => undefined);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);
}

/** Whether the server can't be reached right now (the player then works from downloads). */
export function useOffline(): { offline: boolean } {
  const { offline } = useAuth();
  return { offline };
}

export function downloadKey(kind: OfflineKind, id: string | null): string {
  return collectionKey(kind, id);
}

/** Downloads (or re-syncs) an album, playlist or Liked Songs. */
export function saveForOffline(input: { kind: OfflineKind; id: string | null; name: string; artworkUrl: string | null; tracks: ApiTrack[] }, user: User): void {
  const { tracks } = preparePlayback(input.tracks);
  if (tracks.length === 0) {
    toast.info(`“${input.name}” has nothing to download.`);
    return;
  }
  desktop().offline.save({
    kind: input.kind,
    id: input.id,
    name: input.name,
    artworkUrl: input.artworkUrl,
    tracks,
    quality: useDownloads.getState().quality,
    formats: usePlaybackSettings.getState().formats,
    user: { id: user.id, username: user.username, display_name: user.display_name },
  });
  toast.success(`Downloading “${input.name}”`);
}

export async function removeDownload(key: string, name: string): Promise<void> {
  await desktop().offline.remove(key);
  toast.success(`Removed “${name}” from this computer`);
}

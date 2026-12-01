import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ApiTrack } from "@/lib/api/types";
import { safeStorage } from "@/lib/utils/safe-storage";

/**
 * Settings of this computer's player (not your account's): kept in the app, like a desktop app's own settings.
 * Account-wide ones (streaming quality, crossfade, EQ, lyrics…) are saved to the server instead.
 */
export interface AppPrefs {
  /** Explicit songs play; off skips them (the account's own restriction, set by an administrator, always wins). */
  allowExplicit: boolean;
  /** Smaller rows in Your Library. */
  compactLibrary: boolean;
  /** A desktop notification when the song changes while the window isn't in front. */
  notifyTrackChange: boolean;
  /** The video button and "Watch video" for songs with a music video. */
  musicVideos: boolean;
  /** Where the Lyrics button shows the lyrics: the side panel, or the middle (between Your Library and the side panel). */
  lyricsPlace: LyricsPlace;
}

export type LyricsPlace = "panel" | "middle";

interface AppPrefsStore extends AppPrefs {
  set: (patch: Partial<AppPrefs>) => void;
}

export const useAppPrefs = create<AppPrefsStore>()(
  persist(
    (set) => ({
      allowExplicit: true,
      compactLibrary: false,
      notifyTrackChange: false,
      musicVideos: true,
      lyricsPlace: "panel",
      set: (patch) => set(patch),
    }),
    {
      name: "sonara.desktop.prefs",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ allowExplicit, compactLibrary, notifyTrackChange, musicVideos, lyricsPlace }) => ({ allowExplicit, compactLibrary, notifyTrackChange, musicVideos, lyricsPlace }),
    },
  ),
);

/** Leaves explicit songs out when this computer's setting says so. */
export function withoutExplicit<T extends Pick<ApiTrack, "explicit">>(tracks: T[]): T[] {
  return useAppPrefs.getState().allowExplicit ? tracks : tracks.filter((t) => !t.explicit);
}

import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { videosApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { ApiTrack } from "@/lib/api/types";
import { toPlayerTrack } from "@/lib/library/track-mapping";
import { openVideo } from "@/lib/videos/switch";
import { playableLink, shouldAutoSwitch } from "@/lib/videos/videos";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { playSource } from "@/features/player/play-source";
import { currentPath } from "@/router";
import { useEffect, useRef } from "react";
import { usePlayerStore } from "@/stores/player-store";
import { useUiStore } from "@/stores/ui-store";

export const trackVideosKey = (trackId: string) => ["videos", "track", trackId] as const;

/** The playing track's video, when it has a confirmed one. */
export function useCurrentVideoLink() {
  const trackId = usePlayerStore((s) => s.queue[s.index]?.track.id ?? null);
  const videos = useQuery({
    queryKey: trackVideosKey(trackId ?? ""),
    queryFn: () => videosApi.forTrack(trackId!),
    enabled: Boolean(trackId),
    staleTime: 60_000,
    retry: false,
  });
  return { trackId, link: trackId ? playableLink(videos.data?.items) : null };
}

function show(trackId: string, link: Parameters<typeof openVideo>[1]): void {
  openVideo(trackId, link);
  useUiStore.getState().openRightPanel("video");
}

export const videoPrefsKey = ["me", "video-preferences"] as const;

/**
 * "Switch to music videos automatically" (the account's prefer_video): once per song, when it plays and has a video,
 * the video replaces the audio. Mounted once in the player.
 */
export function AutoVideo() {
  const enabled = useAppPrefs((s) => s.musicVideos);
  const prefs = useQuery({ queryKey: videoPrefsKey, queryFn: videosApi.preferences, staleTime: 5 * 60_000, retry: false, enabled });
  const { trackId, link } = useCurrentVideoLink();
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled || !trackId || !link || !isPlaying || done.current === trackId) return;
    if (shouldAutoSwitch(link, prefs.data?.prefer_video ?? false)) {
      done.current = trackId;
      show(trackId, link);
    }
  }, [enabled, trackId, link, isPlaying, prefs.data]);
  return null;
}

/** Watches the playing track's video (audio pauses; it continues at the same moment for the same recording). */
export async function openCurrentVideo(): Promise<void> {
  const player = usePlayerStore.getState();
  const trackId = player.queue[player.index]?.track.id;
  if (!trackId) return;
  try {
    const link = playableLink((await videosApi.forTrack(trackId)).items);
    if (!link) {
      toast.info("This song has no video yet.");
      return;
    }
    show(trackId, link);
  } catch (error) {
    toast.error(errorMessage(error, "Couldn’t open the video."));
  }
}

/** Watches a track's video from its menu: the track starts playing in the queue first. */
export async function openTrackVideo(track: ApiTrack): Promise<void> {
  try {
    const link = playableLink((await videosApi.forTrack(track.id)).items);
    if (!link) {
      toast.info("This song has no video yet.");
      return;
    }
    const player = usePlayerStore.getState();
    if (player.queue[player.index]?.track.id !== track.id) player.setQueue([toPlayerTrack(track)], 0, { autoplay: false, context: null, source: playSource(null, currentPath()) });
    show(track.id, link);
  } catch (error) {
    toast.error(errorMessage(error, "Couldn’t open the video."));
  }
}

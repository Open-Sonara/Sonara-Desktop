import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useDisplayedTrack, useRemoteState } from "@/components/connect/use-remote";
import { desktop } from "@/desktop/api";
import { useLoadedAppState } from "@/desktop/app-state";
import { artworkApi } from "@/lib/api/endpoints";
import { interpolatePosition } from "@/lib/connect/protocol";
import { absoluteCoverLink, artworkIdOf } from "./discord-cover";
import { artistNames } from "@/lib/player/types";
import { selectRemoteState, useConnectStore } from "@/stores/connect-store";
import { usePlayerStore } from "@/stores/player-store";

/** Where the song is now, in milliseconds: on this computer, or on the device it controls. */
function positionNow(remote: boolean): number {
  if (!remote) return Math.round(usePlayerStore.getState().currentTime * 1000);
  const connect = useConnectStore.getState();
  return Math.round(interpolatePosition(selectRemoteState(connect), connect.stateAt, Date.now()));
}

/** How often the position is sent again while a song plays, so Discord's bar stays right after a seek elsewhere. */
const RESYNC_MS = 30_000;

/**
 * Tells the main process what's playing, for the Discord status (when it's turned on in Settings): the song on this
 * computer, or on another device this one shows (music played on the website shows too). Sent when the song, play and
 * pause or the position (a seek) change, and every 30 seconds while playing.
 */
export function DiscordPresenceReporter() {
  const state = useLoadedAppState();
  const enabled = state.discord.available && state.preferences.discordPresence;
  const { track, remote } = useDisplayedTrack();
  const remoteState = useRemoteState();
  const localPlaying = usePlayerStore((s) => s.isPlaying);
  const seek = usePlayerStore((s) => s.seekRequest);
  const remoteAt = useConnectStore((s) => s.stateAt);
  const playing = remote ? Boolean(remoteState?.playing) : localPlaying;
  const isRemote = Boolean(remote);
  // The cover goes by the server's signed public link (it doesn't change, so it's asked for once per cover). Older
  // servers don't have that link (404), and Sonara's icon stays.
  const artworkId = enabled && state.preferences.discordCover ? artworkIdOf(track?.artwork_url) : null;
  const coverLink = useQuery({
    queryKey: ["artwork-public-link", artworkId],
    queryFn: () => artworkApi.publicLink(artworkId!),
    enabled: Boolean(artworkId),
    staleTime: Infinity,
    gcTime: 60 * 60_000,
    retry: false,
  });
  const imageUrl = artworkId ? absoluteCoverLink(coverLink.data, state.server?.origin) : null;

  useEffect(() => {
    if (!enabled) return;
    const send = () =>
      desktop().setPresence(
        track
          ? {
              playing,
              title: track.title,
              artist: artistNames(track) || null,
              album: track.album?.title ?? null,
              durationMs: track.duration_ms || null,
              positionMs: positionNow(isRemote),
              imageUrl,
            }
          : null,
      );
    send();
    if (!playing) return;
    const timer = window.setInterval(send, RESYNC_MS);
    return () => window.clearInterval(timer);
  }, [enabled, track, playing, seek, isRemote, remoteAt, imageUrl]);

  return null;
}

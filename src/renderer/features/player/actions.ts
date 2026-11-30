import { toast } from "sonner";
import { favoritesApi, playlistsApi, radioApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { ApiTrack } from "@/lib/api/types";
import { preparePlayback, toPlayerTrack } from "@/lib/library/track-mapping";
import type { PlaybackContext, Track } from "@/lib/player/types";
import { useLikesStore } from "@/stores/likes-store";
import { usePlayerStore } from "@/stores/player-store";

/** Plays a list of tracks from `startIndex` (tracks that can't play are left out, with a note). */
export function playTracks(source: ApiTrack[], startIndex = 0, context: PlaybackContext | null = null, options: { shuffle?: boolean } = {}): void {
  const prepared = preparePlayback(source, startIndex);
  if (prepared.tracks.length === 0) {
    toast.error("None of these tracks can be played.");
    return;
  }
  const player = usePlayerStore.getState();
  if (options.shuffle !== undefined && options.shuffle !== player.shuffle) player.toggleShuffle();
  const start = options.shuffle ? Math.floor(Math.random() * prepared.tracks.length) : prepared.startIndex;
  player.setQueue(prepared.tracks, start, { autoplay: true, context });
  if (prepared.startUnplayable) toast.info("That track can’t be played, so the next one started.");
}

export function playNext(tracks: ApiTrack[] | Track[]): void {
  const items = tracks.map((t) => ("stream_url" in t && "format" in t ? toPlayerTrack(t as ApiTrack) : (t as Track)));
  usePlayerStore.getState().playNext(items);
  toast.success(items.length === 1 ? "Plays next" : `${items.length} tracks play next`);
}

export function addToQueue(tracks: ApiTrack[] | Track[]): void {
  const items = tracks.map((t) => ("stream_url" in t && "format" in t ? toPlayerTrack(t as ApiTrack) : (t as Track)));
  usePlayerStore.getState().addToQueue(items);
  toast.success(items.length === 1 ? "Added to the queue" : `${items.length} tracks added to the queue`);
}

export async function setLiked(trackId: string, liked: boolean): Promise<void> {
  const likes = useLikesStore.getState();
  likes.setTrack(trackId, liked);
  try {
    if (liked) await favoritesApi.like("track", trackId);
    else await favoritesApi.unlike("track", trackId);
  } catch (error) {
    likes.setTrack(trackId, !liked);
    toast.error(errorMessage(error, liked ? "Couldn’t add it to Liked Songs." : "Couldn’t remove it from Liked Songs."));
  }
}

export async function addToPlaylist(playlistId: string, playlistName: string, trackIds: string[]): Promise<void> {
  try {
    const result = await playlistsApi.addTracks(playlistId, { track_ids: trackIds });
    const added = (result as { added?: number }).added ?? trackIds.length;
    toast.success(added === 0 ? `Already in ${playlistName}` : `Added to ${playlistName}`);
  } catch (error) {
    toast.error(errorMessage(error, `Couldn’t add to ${playlistName}.`));
  }
}

/** A radio of similar music, starting with the track (or the artist). */
export async function startRadio(kind: "track" | "artist", id: string, seed?: ApiTrack): Promise<void> {
  try {
    const { tracks } = kind === "track" ? await radioApi.track(id) : await radioApi.artist(id);
    const list = seed ? [seed, ...tracks.filter((t) => t.id !== seed.id)] : tracks;
    if (list.length === 0) {
      toast.info("There isn’t enough similar music in the library for a radio yet.");
      return;
    }
    playTracks(list, 0, { type: "radio", id });
  } catch (error) {
    toast.error(errorMessage(error, "Couldn’t start the radio."));
  }
}

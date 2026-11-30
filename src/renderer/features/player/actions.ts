import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { favoritesApi, playlistsApi, radioApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiTrack } from "@/lib/api/types";
import { preparePlayback, toPlayerTrack } from "@/lib/library/track-mapping";
import type { PlaybackContext, Track } from "@/lib/player/types";
import { useLikesStore } from "@/stores/likes-store";
import { usePlayerStore } from "@/stores/player-store";
import { selectRemoteDevice, selectRemoteState, useConnectStore } from "@/stores/connect-store";
import { sendRemoteCommand } from "@/components/connect/use-remote";
import { radioContext } from "@/lib/discovery/discovery";
import { useAppPrefs, withoutExplicit } from "@/features/settings/app-prefs";
import { recordAdded } from "@/features/undo/playlist-changes";
import { changeQueue } from "@/features/undo/queue-changes";
import { recordChange } from "@/features/undo/undo";

/**
 * Plays a list of tracks from `startIndex`. Tracks that can't play are left out, and explicit ones when this
 * computer's setting says so (a chosen explicit song moves the start on to the next one).
 */
export function playTracks(source: ApiTrack[], startIndex = 0, context: PlaybackContext | null = null, options: { shuffle?: boolean } = {}): void {
  const start0 = source[startIndex];
  const allowed = withoutExplicit(source);
  let from = start0 ? allowed.indexOf(start0) : 0;
  if (from < 0) from = allowed.findIndex((t) => source.indexOf(t) > startIndex);
  const prepared = preparePlayback(allowed, Math.max(0, from));
  if (prepared.tracks.length === 0) {
    toast.error(allowed.length === 0 && source.length > 0 ? "These songs are explicit, and explicit content is off in Settings." : "None of these tracks can be played.");
    return;
  }
  const player = usePlayerStore.getState();
  if (options.shuffle !== undefined && options.shuffle !== player.shuffle) player.toggleShuffle();
  const start = options.shuffle ? Math.floor(Math.random() * prepared.tracks.length) : prepared.startIndex;
  player.setQueue(prepared.tracks, start, { autoplay: true, context });
  if (prepared.startUnplayable) toast.info("That track can’t be played, so the next one started.");
}

const songs = (count: number, title?: string) => (count === 1 && title ? `“${title}”` : count === 1 ? "1 song" : `${count} songs`);

export function playNext(tracks: ApiTrack[] | Track[]): void {
  const items = withoutExplicitItems(tracks).map((t) => ("stream_url" in t && "format" in t ? toPlayerTrack(t as ApiTrack) : (t as Track)));
  if (items.length === 0) return;
  changeQueue(`${songs(items.length, items[0]?.title)} ${items.length === 1 ? "plays" : "play"} next`, () => usePlayerStore.getState().playNext(items), { notify: true });
}

export function addToQueue(tracks: ApiTrack[] | Track[]): void {
  const items = withoutExplicitItems(tracks).map((t) => ("stream_url" in t && "format" in t ? toPlayerTrack(t as ApiTrack) : (t as Track)));
  if (items.length === 0) return;
  changeQueue(`Added ${songs(items.length, items[0]?.title)} to the queue`, () => usePlayerStore.getState().addToQueue(items), { notify: true });
}

/** Saves songs to Liked Songs or removes them (shown at once); throws, after putting them back, when that fails. */
async function saveLiked(trackIds: string[], liked: boolean): Promise<void> {
  const likes = useLikesStore.getState();
  const before = new Map(trackIds.map((id) => [id, likes.tracks[id]]));
  for (const id of trackIds) likes.setTrack(id, liked);
  try {
    await Promise.all(trackIds.map((id) => (liked ? favoritesApi.like("track", id) : favoritesApi.unlike("track", id))));
  } catch (error) {
    for (const id of trackIds) likes.setTrack(id, before.get(id) ?? !liked);
    throw error;
  }
}

/** Saves a song to Liked Songs or removes it; Ctrl+Z takes it back. */
export async function setLiked(trackId: string, liked: boolean, title?: string): Promise<void> {
  await setLikedMany([{ id: trackId, title }], liked);
}

/** Saves songs to Liked Songs or removes them, as one change Ctrl+Z (or, with `notify`, the toast) takes back. */
export async function setLikedMany(tracks: { id: string; title?: string }[], liked: boolean, { notify = false } = {}): Promise<void> {
  const ids = tracks.map((t) => t.id);
  if (ids.length === 0) return;
  try {
    await saveLiked(ids, liked);
  } catch (error) {
    toast.error(errorMessage(error, liked ? "Couldn’t add it to Liked Songs." : "Couldn’t remove it from Liked Songs."));
    return;
  }
  const what = songs(ids.length, tracks[0]?.title);
  recordChange(
    liked ? `Saved ${what} to Liked Songs` : `Removed ${what} from Liked Songs`,
    () => saveLiked(ids, !liked),
    () => saveLiked(ids, liked),
    { notify },
  );
}

/** Turns the volume up or down by `delta` (0–1), on the device that plays (this one, or the one it controls). */
export function changeVolume(delta: number): void {
  const connect = useConnectStore.getState();
  const remote = selectRemoteState(connect);
  if (selectRemoteDevice(connect) && remote) {
    sendRemoteCommand("volume", Math.round(Math.min(1, Math.max(0, (remote.volume ?? 1) + delta)) * 1000) / 1000);
    return;
  }
  const player = usePlayerStore.getState();
  const from = player.muted ? 0 : player.volume;
  player.setVolume(Math.min(1, Math.max(0, from + delta)));
}

/**
 * Adds songs to a playlist; with the query client, the playlist's page and Your Library show them at once. The toast's
 * Undo (or Ctrl+Z) removes them again.
 */
export async function addToPlaylist(playlistId: string, playlistName: string, trackIds: string[], queryClient?: QueryClient): Promise<void> {
  try {
    const result = await playlistsApi.addTracks(playlistId, { track_ids: trackIds });
    const added = (result as { added?: number }).added ?? trackIds.length;
    if (added === 0) toast.success(`Already in ${playlistName}`);
    else if (result.entry_ids?.length) recordAdded(queryClient, { id: playlistId, name: playlistName }, trackIds, result.entry_ids, true);
    else toast.success(`Added to ${playlistName}`);
    if (queryClient && added > 0) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlist(playlistId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
      void queryClient.invalidateQueries({ queryKey: ["workspace"] });
    }
  } catch (error) {
    toast.error(errorMessage(error, `Couldn’t add to ${playlistName}.`));
  }
}

function withoutExplicitItems(tracks: ApiTrack[] | Track[]): (ApiTrack | Track)[] {
  const list = tracks as (ApiTrack | Track)[];
  const kept = useAppPrefs.getState().allowExplicit ? list : list.filter((t) => !("explicit" in t && t.explicit));
  if (kept.length < list.length) toast.info("Explicit songs are left out (explicit content is off in Settings).");
  return kept;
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
    playTracks(list, 0, radioContext(kind, id));
  } catch (error) {
    toast.error(errorMessage(error, "Couldn’t start the radio."));
  }
}

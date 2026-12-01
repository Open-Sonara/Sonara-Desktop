import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { ContextMenu, DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { playlistsApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiTrack } from "@/lib/api/types";
import { addToPlaylist, addToQueue, playNext, setLiked, setLikedMany, startRadio } from "@/features/player/actions";
import { useLibraryDialog } from "@/features/library/library-actions";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { useCanChangeLyrics, useLyricsDialog } from "@/features/lyrics/lyrics-dialog";
import { openTrackVideo } from "@/features/video/open-video";
import { navigate } from "@/router";
import { useLikesStore, useTrackLiked } from "@/stores/likes-store";

export type MenuKit = typeof ContextMenu | typeof DropdownMenu;
type Kit = MenuKit;
export type ExtraItems = (kit: MenuKit) => ReactNode;

export const menuContent =
  "z-50 min-w-[220px] overflow-hidden rounded-md border border-line bg-raised p-1 text-[13px] text-fg shadow-menu";
export const menuItem =
  "flex h-9 cursor-default select-none items-center gap-2.5 rounded-sm px-2.5 outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-hover";
export const menuSeparator = "my-1 h-px bg-line";

/** The songs to add: known already, or loaded when a playlist is chosen (a whole album, playlist or mix). */
export type TrackIds = string[] | (() => Promise<string[]>);

async function resolveIds(trackIds: TrackIds): Promise<string[] | null> {
  if (Array.isArray(trackIds)) return trackIds;
  try {
    return await trackIds();
  } catch (error) {
    toast.error(errorMessage(error, "Couldn’t load the songs."));
    return null;
  }
}

function PlaylistItems({ kit, trackIds, exclude, newName }: { kit: Kit; trackIds: TrackIds; exclude?: string | null; newName?: string }) {
  const playlists = useQuery({ queryKey: queryKeys.playlists, queryFn: playlistsApi.list, staleTime: 60_000 });
  const open = useLibraryDialog((s) => s.open);
  const queryClient = useQueryClient();
  const editable = (playlists.data?.playlists ?? []).filter((p) => (p.access?.can_add ?? p.is_owner) && p.id !== exclude);
  const add = async (id: string, name: string) => {
    const ids = await resolveIds(trackIds);
    if (ids?.length) await addToPlaylist(id, name, ids, queryClient);
  };
  const create = async () => {
    const ids = await resolveIds(trackIds);
    if (ids) open({ kind: "create-playlist", trackIds: ids, name: newName });
  };
  return (
    <>
      <kit.Item className={menuItem} onSelect={() => void create()}>
        New playlist…
      </kit.Item>
      {(playlists.isPending || editable.length > 0) && <kit.Separator className={menuSeparator} />}
      {playlists.isPending && (
        <kit.Item className={menuItem} disabled>
          Loading playlists…
        </kit.Item>
      )}
      {editable.slice(0, 50).map((p) => (
        <kit.Item key={p.id} className={menuItem} onSelect={() => void add(p.id, p.name)}>
          <span className="truncate">{p.name}</span>
        </kit.Item>
      ))}
    </>
  );
}

/**
 * "Add to playlist" with its submenu of playlists you may add to (without `exclude`, the playlist itself); **New
 * playlist…** suggests `newName`.
 */
export function AddToPlaylistSub({ kit, trackIds, exclude, newName }: { kit: Kit; trackIds: TrackIds; exclude?: string | null; newName?: string }) {
  return (
    <kit.Sub>
      <kit.SubTrigger className={menuItem}>
        Add to playlist
        <ChevronRight className="ml-auto size-4 text-muted" aria-hidden />
      </kit.SubTrigger>
      <kit.Portal>
        <kit.SubContent className={`${menuContent} max-h-[60vh] overflow-y-auto`} sideOffset={4}>
          <PlaylistItems kit={kit} trackIds={trackIds} exclude={exclude} newName={newName} />
        </kit.SubContent>
      </kit.Portal>
    </kit.Sub>
  );
}

/** What can be done with a track: the same items in the right-click menu and the "…" button's menu. */
export function TrackMenuItems({ kit, track, extra }: { kit: Kit; track: ApiTrack; extra?: ExtraItems }) {
  const liked = useTrackLiked(track.id, track.liked ?? false);
  const musicVideos = useAppPrefs((s) => s.musicVideos);
  const canChangeLyrics = useCanChangeLyrics();
  const openLyrics = useLyricsDialog((s) => s.open);
  return (
    <>
      <kit.Item className={menuItem} onSelect={() => playNext([track])}>
        Play next
      </kit.Item>
      <kit.Item className={menuItem} onSelect={() => addToQueue([track])}>
        Add to queue
      </kit.Item>
      <kit.Item className={menuItem} onSelect={() => void startRadio("track", track.id, track)}>
        Start radio
      </kit.Item>
      <kit.Separator className={menuSeparator} />
      <AddToPlaylistSub kit={kit} trackIds={[track.id]} />
      <kit.Item className={menuItem} onSelect={() => void setLiked(track.id, !liked, track.title)}>
        {liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      </kit.Item>
      {extra?.(kit)}
      <kit.Separator className={menuSeparator} />
      {canChangeLyrics && (
        <kit.Item className={menuItem} onSelect={() => openLyrics({ id: track.id, title: track.title })}>
          Change lyrics…
        </kit.Item>
      )}
      {track.has_video && musicVideos && (
        <kit.Item className={menuItem} onSelect={() => void openTrackVideo(track)}>
          Watch video
        </kit.Item>
      )}
      {track.album && (
        <kit.Item className={menuItem} onSelect={() => navigate(`/album/${track.album!.id}`)}>
          Go to album
        </kit.Item>
      )}
      {track.artists.map((a) => (
        <kit.Item key={a.id} className={menuItem} onSelect={() => navigate(`/artist/${a.id}`)}>
          <span className="truncate">Go to {track.artists.length > 1 ? a.name : "artist"}</span>
        </kit.Item>
      ))}
    </>
  );
}

/** A song as far as liking it goes (from a list or the queue). */
type Likeable = { id: string; title?: string; liked?: boolean | null };

/** Saves the songs to Liked Songs, or removes them when all of them are liked already. */
export function toggleLikedAll(tracks: Likeable[], allLiked: boolean): void {
  void setLikedMany(
    tracks.filter((t) => isLiked(t) === allLiked),
    !allLiked,
    { notify: true },
  );
}

function isLiked(track: Likeable): boolean {
  return useLikesStore.getState().tracks[track.id] ?? track.liked ?? false;
}

/** What can be done with several selected songs at once. */
/** Whether every one of the songs is in Liked Songs (kept current). */
export function useAllLiked(tracks: Likeable[]): boolean {
  return useLikesStore((s) => tracks.every((t) => s.tracks[t.id] ?? t.liked ?? false));
}

export function SelectionMenuItems({ kit, tracks, extra }: { kit: Kit; tracks: ApiTrack[]; extra?: ExtraItems }) {
  const allLiked = useAllLiked(tracks);
  return (
    <>
      <kit.Label className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-muted">{tracks.length} songs selected</kit.Label>
      <kit.Item className={menuItem} onSelect={() => playNext(tracks)}>
        Play next
      </kit.Item>
      <kit.Item className={menuItem} onSelect={() => addToQueue(tracks)}>
        Add to queue
      </kit.Item>
      <kit.Separator className={menuSeparator} />
      <AddToPlaylistSub kit={kit} trackIds={tracks.map((t) => t.id)} />
      <kit.Item className={menuItem} onSelect={() => toggleLikedAll(tracks, allLiked)}>
        {allLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
      </kit.Item>
      {extra?.(kit)}
    </>
  );
}

/** Right-click on a track row; with `selection` (more than one song), the menu is for all of them. */
export function TrackContextMenu({ track, children, extra, selection }: { track: ApiTrack; children: ReactNode; extra?: ExtraItems; selection?: ApiTrack[] }) {
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} collisionPadding={8}>
          {selection && selection.length > 1 ? (
            <SelectionMenuItems kit={ContextMenu} tracks={selection} extra={extra} />
          ) : (
            <TrackMenuItems kit={ContextMenu} track={track} extra={extra} />
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** The "…" button's menu for a track (for all selected songs when it's one of several selected). */
export function TrackDropdown({ track, trigger, extra, selection }: { track: ApiTrack; trigger: ReactNode; extra?: ExtraItems; selection?: ApiTrack[] }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={menuContent} align="end" collisionPadding={8}>
          {selection && selection.length > 1 ? (
            <SelectionMenuItems kit={DropdownMenu} tracks={selection} extra={extra} />
          ) : (
            <TrackMenuItems kit={DropdownMenu} track={track} extra={extra} />
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

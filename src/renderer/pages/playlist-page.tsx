import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CoverGrid } from "@/components/artwork";
import { ActionRow, CollectionHeader, Dot, Page, PageError, PageSkeleton } from "@/components/page";
import { ListFilter } from "@/components/list-filter";
import { matchesFilter } from "@/features/library/track-filter";
import { pendingSongs, type PendingSong } from "@/features/library/pending-songs";
import { BUSY_REFRESH_MS, IDLE_REFRESH_MS, usePlaylistProgress } from "@/features/library/playlist-progress";
import { TrackList } from "@/components/track-list";
import { Button } from "@/components/ui";
import { EntryMoreButton, SaveToLibraryButton } from "@/features/library/library-entry";
import { PlaylistDetailsDialog } from "@/features/library/playlist-details-dialog";
import { PlaylistFinder } from "@/features/library/playlist-finder";
import { DownloadButton } from "@/features/offline/download-button";
import { useKeepDownloadInStep } from "@/features/offline/keep-in-step";
import { playTracks } from "@/features/player/actions";
import { moveSongs, removeSongs } from "@/features/undo/playlist-changes";
import { playlistsApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiTrack, Paginated, PlaylistEntry } from "@/lib/api/types";
import { formatLongDuration } from "@/lib/library/track-mapping";
import { useCollectionPlaying } from "./use-collection-playing";

const PAGE = 200;

export function PlaylistPage({ id }: { id: string }) {
  const queryClient = useQueryClient();
  // The playlist keeps itself current while it’s open: often while songs are on their way into it, otherwise every
  // 10 seconds and when the window comes back to the front.
  const [refresh, setRefresh] = useState(IDLE_REFRESH_MS);
  const playlist = useQuery({ queryKey: queryKeys.playlist(id), queryFn: () => playlistsApi.get(id), refetchInterval: refresh, refetchOnWindowFocus: "always" });
  const progress = usePlaylistProgress(id, playlist.data?.kind);
  const busyRefresh = progress.busy ? BUSY_REFRESH_MS : IDLE_REFRESH_MS;
  if (busyRefresh !== refresh) setRefresh(busyRefresh);
  const entries = useInfiniteQuery({
    queryKey: [...queryKeys.playlist(id), "entries"],
    queryFn: ({ pageParam }) => playlistsApi.entries(id, { limit: PAGE, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last as { next_cursor?: string | null }).next_cursor ?? null,
    refetchInterval: refresh,
    refetchOnWindowFocus: "always",
  });
  // A downloaded playlist follows its songs: one added here (or anywhere) downloads, with a ring in place of its number.
  const allTracks = useMemo(
    () => (entries.data && !entries.hasNextPage ? (entries.data.pages.flatMap((page) => page.items.map((e) => e.track)).filter(Boolean) as ApiTrack[]) : null),
    [entries.data, entries.hasNextPage],
  );
  useKeepDownloadInStep("playlist", id, playlist.data?.name ?? "", playlist.data ? (playlist.data.artwork_url ?? playlist.data.cover_urls[0] ?? null) : null, playlist.data ? allTracks : null);
  const { playing, current, toggle } = useCollectionPlaying("playlist", id);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState("");
  if (playlist.isPending || entries.isPending) return <PageSkeleton />;
  if (playlist.isError) return <PageError error={playlist.error} onRetry={() => void playlist.refetch()} what="This playlist" />;
  if (entries.isError) return <PageError error={entries.error} onRetry={() => void entries.refetch()} what="This playlist" />;

  const p = playlist.data;
  const loaded = entries.data.pages.flatMap((page) => page.items);
  const rows = loaded.filter((e) => e.track);
  const tracks = rows.map((e) => e.track!) as ApiTrack[];
  // Searching in the playlist shows the matching songs; playing one still plays the playlist from there.
  const visible = filter.trim() ? rows.filter((e) => matchesFilter(e.track!, filter)) : rows;
  const visibleTracks = visible.map((e) => e.track!) as ApiTrack[];
  const context = { type: "playlist", id };
  const canRemove = p.access?.can_remove ?? p.is_owner;
  const canEdit = p.access?.can_edit ?? p.is_owner;
  const canAdd = (p.access?.can_add ?? p.is_owner) && p.kind !== "smart";
  const canReorder = (p.access?.can_reorder ?? p.is_owner) && p.kind !== "smart" && !entries.hasNextPage;
  const entriesKey = [...queryKeys.playlist(id), "entries"];
  // Songs it can’t play yet, greyed out in their place (not while searching in it).
  const pending = filter.trim() ? [] : pendingSongs(loaded, progress.subscriptionEntries, progress.downloads);
  const removePending = async (song: PendingSong) => {
    if (!song.entryId) return;
    try {
      await playlistsApi.removeEntries(id, [song.entryId]);
      await queryClient.invalidateQueries({ queryKey: queryKeys.playlist(id) });
      toast.success(`Removed “${song.title}” from ${p.name}`);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t remove it from the playlist."));
    }
  };

  // Drag songs to a new place (several selected ones keep their order): shown at once, then saved; if the playlist
  // changed meanwhile, it reloads.
  const move = async (from: number[], to: number, place: "before" | "after") => {
    const moving = from.map((i) => rows[i]).filter((e): e is PlaylistEntry => Boolean(e));
    const target = rows[to];
    if (moving.length === 0 || !target || moving.some((e) => e.id === target.id)) return;
    const ids = new Set(moving.map((e) => e.id));
    const before = loaded.map((e) => e.id);
    const anchor = { [place === "before" ? "before_entry_id" : "after_entry_id"]: target.id };
    queryClient.setQueryData<InfiniteData<Paginated<PlaylistEntry>>>(entriesKey, (data) => {
      if (!data) return data;
      const all = data.pages.flatMap((page) => page.items).filter((e) => !ids.has(e.id));
      const at = all.findIndex((e) => e.id === target.id);
      all.splice(place === "before" ? at : at + 1, 0, ...moving);
      return { ...data, pages: data.pages.map((page, i) => ({ ...page, items: i === 0 ? all : [] })) };
    });
    try {
      await moveSongs(queryClient, { id, name: p.name, version: p.version }, before, [...ids], anchor);
    } catch (error) {
      toast.error(errorMessage(error, moving.length === 1 ? "Couldn’t move the song." : "Couldn’t move the songs."));
      await queryClient.invalidateQueries({ queryKey: queryKeys.playlist(id) });
    }
  };

  const remove = async (removing: PlaylistEntry[]) => {
    if (removing.length === 0) return;
    try {
      await removeSongs(queryClient, { id, name: p.name }, loaded, removing);
    } catch (error) {
      toast.error(errorMessage(error, removing.length === 1 ? "Couldn’t remove it from the playlist." : "Couldn’t remove them from the playlist."));
    }
  };

  return (
    <Page label={p.name}>
      <CollectionHeader
        cover={<CoverGrid urls={p.cover_urls} artwork={p.artwork_url} size={512} />}
        kind={p.kind === "smart" ? "Smart playlist" : "Playlist"}
        title={p.name}
        description={p.description || null}
        onEdit={canEdit ? () => setEditing(true) : undefined}
        details={
          <>
            <span className="font-semibold text-fg">{p.owner.display_name || p.owner.username}</span>
            <Dot />
            <span>
              {p.entry_count} {p.entry_count === 1 ? "song" : "songs"}
              {p.duration_ms > 0 && `, ${formatLongDuration(p.duration_ms)}`}
            </span>
          </>
        }
      />
      <ActionRow
        playLabel={`Play ${p.name}`}
        playing={playing}
        disabled={tracks.length === 0}
        onPlay={() => (current ? toggle() : playTracks(tracks, 0, context))}
        onShuffle={() => playTracks(tracks, 0, context, { shuffle: true })}
      >
        {!p.is_owner && <SaveToLibraryButton type="playlist" id={id} title={p.name} />}
        <DownloadButton kind="playlist" id={id} name={p.name} artworkUrl={p.artwork_url ?? p.cover_urls[0] ?? null} />
        <EntryMoreButton libraryKey={`playlist:${id}`} title={p.name} />
        {tracks.length > 0 && <ListFilter value={filter} onChange={setFilter} label="Search in playlist" />}
      </ActionRow>
      {tracks.length === 0 && pending.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">This playlist is empty.{canAdd ? " Find songs below, drag them here from any list, or use “Add to playlist” in a song’s menu." : ""}</p>
      ) : visible.length === 0 && pending.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">No songs in this playlist match “{filter.trim()}”.</p>
      ) : (
        <TrackList
          label={`Songs in ${p.name}`}
          tracks={visibleTracks}
          rowKeys={visible.map((e) => e.id)}
          onPlay={(i) => playTracks(tracks, rows.indexOf(visible[i]!), context)}
          onMove={canReorder && visible === rows ? (from, to, place) => void move(from, to, place) : undefined}
          onRemove={canRemove ? (indexes) => void remove(indexes.map((i) => visible[i]).filter((e): e is PlaylistEntry => Boolean(e))) : undefined}
          removeLabel="Remove from this playlist"
          pending={pending}
          onRemovePending={canRemove ? (song) => void removePending(song) : undefined}
        />
      )}
      {entries.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button busy={entries.isFetchingNextPage} onClick={() => void entries.fetchNextPage()}>
            Show more
          </Button>
        </div>
      )}
      {canAdd && <PlaylistFinder key={id} playlistId={id} playlistName={p.name} trackIds={tracks.map((t) => t.id)} startOpen={tracks.length === 0} />}
      {canEdit && <PlaylistDetailsDialog playlist={p} open={editing} onOpenChange={setEditing} />}
    </Page>
  );
}

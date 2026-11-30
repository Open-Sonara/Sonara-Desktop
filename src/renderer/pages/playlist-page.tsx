import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CoverGrid } from "@/components/artwork";
import { ActionRow, CollectionHeader, Dot, Page, PageError, PageSkeleton } from "@/components/page";
import { ListFilter } from "@/components/list-filter";
import { matchesFilter } from "@/features/library/track-filter";
import { TrackList } from "@/components/track-list";
import { menuItem } from "@/components/track-menu";
import { Button } from "@/components/ui";
import { EntryMoreButton, SaveToLibraryButton } from "@/features/library/library-entry";
import { PlaylistDetailsDialog } from "@/features/library/playlist-details-dialog";
import { PlaylistFinder } from "@/features/library/playlist-finder";
import { DownloadButton } from "@/features/offline/download-button";
import { playTracks } from "@/features/player/actions";
import { playlistsApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiTrack, Paginated, PlaylistEntry } from "@/lib/api/types";
import { formatLongDuration } from "@/lib/library/track-mapping";
import { useCollectionPlaying } from "./use-collection-playing";

const PAGE = 200;

export function PlaylistPage({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const playlist = useQuery({ queryKey: queryKeys.playlist(id), queryFn: () => playlistsApi.get(id) });
  const entries = useInfiniteQuery({
    queryKey: [...queryKeys.playlist(id), "entries"],
    queryFn: ({ pageParam }) => playlistsApi.entries(id, { limit: PAGE, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last as { next_cursor?: string | null }).next_cursor ?? null,
  });
  const { playing, current, toggle } = useCollectionPlaying("playlist", id);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState("");
  if (playlist.isPending || entries.isPending) return <PageSkeleton />;
  if (playlist.isError) return <PageError error={playlist.error} onRetry={() => void playlist.refetch()} what="This playlist" />;
  if (entries.isError) return <PageError error={entries.error} onRetry={() => void entries.refetch()} what="This playlist" />;

  const p = playlist.data;
  const rows = entries.data.pages.flatMap((page) => page.items).filter((e) => e.track);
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

  // Drag a song to a new place: shown at once, then saved; if the playlist changed meanwhile, it reloads.
  const move = async (from: number, to: number, place: "before" | "after") => {
    const moved = rows[from];
    const target = rows[to];
    if (!moved || !target) return;
    queryClient.setQueryData<InfiniteData<Paginated<PlaylistEntry>>>(entriesKey, (data) => {
      if (!data) return data;
      const all = data.pages.flatMap((page) => page.items).filter((e) => e.id !== moved.id);
      const at = all.findIndex((e) => e.id === target.id);
      all.splice(place === "before" ? at : at + 1, 0, moved);
      return { ...data, pages: data.pages.map((page, i) => ({ ...page, items: i === 0 ? all : [] })) };
    });
    try {
      const saved = await playlistsApi.reorder(id, { entry_ids: [moved.id], [place === "before" ? "before_entry_id" : "after_entry_id"]: target.id, expected_version: p.version });
      queryClient.setQueryData(queryKeys.playlist(id), saved);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t move the song."));
      await queryClient.invalidateQueries({ queryKey: queryKeys.playlist(id) });
    }
  };

  const remove = async (entry: PlaylistEntry | undefined) => {
    if (!entry) return;
    try {
      await playlistsApi.removeEntries(id, [entry.id]);
      await queryClient.invalidateQueries({ queryKey: queryKeys.playlist(id) });
      toast.success(`Removed from ${p.name}`);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t remove it from the playlist."));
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
      {tracks.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">This playlist is empty.{canAdd ? " Find songs below, drag them here from any list, or use “Add to playlist” in a song’s menu." : ""}</p>
      ) : visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">No songs in this playlist match “{filter.trim()}”.</p>
      ) : (
        <TrackList
          label={`Songs in ${p.name}`}
          tracks={visibleTracks}
          onPlay={(i) => playTracks(tracks, rows.indexOf(visible[i]!), context)}
          onMove={canReorder && visible === rows ? (from, to, place) => void move(from, to, place) : undefined}
          rowMenu={
            canRemove
              ? (_track, index, kit) => (
                  <kit.Item className={menuItem} onSelect={() => void remove(visible[index])}>
                    Remove from this playlist
                  </kit.Item>
                )
              : undefined
          }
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

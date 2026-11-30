import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CoverGrid } from "@/components/artwork";
import { ActionRow, CollectionHeader, Dot, Page, PageError, PageSkeleton } from "@/components/page";
import { TrackList } from "@/components/track-list";
import { menuItem } from "@/components/track-menu";
import { Button } from "@/components/ui";
import { EntryMoreButton, SaveToLibraryButton } from "@/features/library/library-entry";
import { DownloadButton } from "@/features/offline/download-button";
import { playTracks } from "@/features/player/actions";
import { playlistsApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiTrack } from "@/lib/api/types";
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
  if (playlist.isPending || entries.isPending) return <PageSkeleton />;
  if (playlist.isError) return <PageError error={playlist.error} onRetry={() => void playlist.refetch()} what="This playlist" />;
  if (entries.isError) return <PageError error={entries.error} onRetry={() => void entries.refetch()} what="This playlist" />;

  const p = playlist.data;
  const rows = entries.data.pages.flatMap((page) => page.items).filter((e) => e.track);
  const tracks = rows.map((e) => e.track!) as ApiTrack[];
  const context = { type: "playlist", id };
  const canRemove = p.access?.can_remove ?? p.is_owner;

  const remove = async (index: number) => {
    const entry = rows[index];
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
        cover={<CoverGrid urls={p.cover_urls} fallback={p.artwork_url} size={512} />}
        kind={p.kind === "smart" ? "Smart playlist" : "Playlist"}
        title={p.name}
        description={p.description || null}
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
      </ActionRow>
      {tracks.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">This playlist is empty. Add songs with “Add to playlist” in a song’s menu.</p>
      ) : (
        <TrackList
          label={`Songs in ${p.name}`}
          tracks={tracks}
          onPlay={(i) => playTracks(tracks, i, context)}
          rowMenu={
            canRemove
              ? (_track, index, kit) => (
                  <kit.Item className={menuItem} onSelect={() => void remove(index)}>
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
    </Page>
  );
}

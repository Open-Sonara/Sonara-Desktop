import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { ApiTrack } from "@/lib/api/types";
import { Heart } from "lucide-react";
import { ActionRow, CollectionHeader, Dot, Page, PageError, PageSkeleton } from "@/components/page";
import { ListFilter } from "@/components/list-filter";
import { matchesFilter } from "@/features/library/track-filter";
import { TrackList } from "@/components/track-list";
import { Button } from "@/components/ui";
import { EntryMoreButton } from "@/features/library/library-entry";
import { DownloadButton } from "@/features/offline/download-button";
import { useKeepDownloadInStep } from "@/features/offline/keep-in-step";
import { playTracks } from "@/features/player/actions";
import { favoritesApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import { useAuth } from "@/lib/auth/auth-provider";
import { useCollectionPlaying } from "./use-collection-playing";

const PAGE = 200;

export function LikedPage() {
  const { user } = useAuth();
  const liked = useInfiniteQuery({
    queryKey: queryKeys.likedTracks,
    queryFn: ({ pageParam }) => favoritesApi.tracks({ limit: PAGE, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor ?? null,
  });
  const allTracks = useMemo(
    () => (liked.data && !liked.hasNextPage ? (liked.data.pages.flatMap((p) => p.items.map((i) => i.track)).filter(Boolean) as ApiTrack[]) : null),
    [liked.data, liked.hasNextPage],
  );
  useKeepDownloadInStep("liked", null, "Liked Songs", null, allTracks);
  const { playing, current, toggle } = useCollectionPlaying("liked", null);
  const [filter, setFilter] = useState("");
  if (liked.isPending) return <PageSkeleton />;
  if (liked.isError) return <PageError error={liked.error} onRetry={() => void liked.refetch()} what="Your Liked Songs" />;
  const tracks = liked.data.pages.flatMap((p) => p.items.map((i) => i.track)).filter(Boolean);
  const context = { type: "liked", id: null };
  // Searching shows the matching songs; playing one still plays Liked Songs from there.
  const visible = filter.trim() ? tracks.filter((t) => matchesFilter(t, filter)) : tracks;
  return (
    <Page label="Liked Songs">
      <CollectionHeader
        cover={
          <div className="grid place-items-center rounded-md bg-gradient-to-br from-brand to-[#8f2e0e] text-white">
            <Heart className="size-[38%]" fill="currentColor" aria-hidden />
          </div>
        }
        kind="Playlist"
        title="Liked Songs"
        details={
          <>
            {user && <span className="font-semibold text-fg">{user.display_name || user.username}</span>}
            <Dot />
            <span>
              {tracks.length}
              {liked.hasNextPage ? "+" : ""} {tracks.length === 1 ? "song" : "songs"}
            </span>
          </>
        }
      />
      <ActionRow
        playLabel="Play Liked Songs"
        playing={playing}
        disabled={tracks.length === 0}
        onPlay={() => (current ? toggle() : playTracks(tracks, 0, context))}
        onShuffle={() => playTracks(tracks, 0, context, { shuffle: true })}
      >
        <DownloadButton kind="liked" id={null} name="Liked Songs" artworkUrl={null} />
        <EntryMoreButton libraryKey="liked" title="Liked Songs" />
        {tracks.length > 0 && <ListFilter value={filter} onChange={setFilter} label="Search in Liked Songs" />}
      </ActionRow>
      {tracks.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">Songs you like show up here. Use the heart next to a song.</p>
      ) : visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">No liked songs match “{filter.trim()}”{liked.hasNextPage ? " in the songs loaded so far" : ""}.</p>
      ) : (
        <TrackList label="Liked Songs" tracks={visible} onPlay={(i) => playTracks(tracks, tracks.indexOf(visible[i]!), context)} />
      )}
      {liked.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button busy={liked.isFetchingNextPage} onClick={() => void liked.fetchNextPage()}>
            Show more
          </Button>
        </div>
      )}
    </Page>
  );
}

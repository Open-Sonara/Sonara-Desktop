import { useQuery } from "@tanstack/react-query";
import { Artwork } from "@/components/artwork";
import { ActionRow, CollectionHeader, Dot, Page, PageError, PageSkeleton } from "@/components/page";
import { TrackList } from "@/components/track-list";
import { EntryMoreButton, SaveToLibraryButton } from "@/features/library/library-entry";
import { DownloadButton } from "@/features/offline/download-button";
import { playTracks } from "@/features/player/actions";
import { albumsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import { formatLongDuration, totalDurationMs } from "@/lib/library/track-mapping";
import { Link } from "@/router";
import { useCollectionPlaying } from "./use-collection-playing";

export function AlbumPage({ id }: { id: string }) {
  const album = useQuery({ queryKey: queryKeys.album(id), queryFn: () => albumsApi.get(id) });
  const { playing, current, toggle } = useCollectionPlaying("album", id);
  if (album.isPending) return <PageSkeleton />;
  if (album.isError) return <PageError error={album.error} onRetry={() => void album.refetch()} what="This album" />;
  const a = album.data;
  const context = { type: "album", id };
  const kind = a.compilation ? "Compilation" : a.album_type === "single" ? "Single" : a.album_type === "ep" ? "EP" : "Album";
  return (
    <Page label={a.title}>
      <CollectionHeader
        cover={<Artwork src={a.artwork_url} size={512} />}
        kind={kind}
        title={a.title}
        details={
          <>
            {a.artist && (
              <Link to={`/artist/${a.artist.id}`} className="font-semibold text-fg hover:underline">
                {a.artist.name}
              </Link>
            )}
            {a.year && (
              <>
                <Dot />
                <span>{a.year}</span>
              </>
            )}
            <Dot />
            <span>
              {a.tracks.length} {a.tracks.length === 1 ? "song" : "songs"}, {formatLongDuration(totalDurationMs(a.tracks))}
            </span>
          </>
        }
      />
      <ActionRow
        playLabel={`Play ${a.title}`}
        playing={playing}
        disabled={a.tracks.length === 0}
        onPlay={() => (current ? toggle() : playTracks(a.tracks, 0, context))}
        onShuffle={() => playTracks(a.tracks, 0, context, { shuffle: true })}
      >
        <SaveToLibraryButton type="album" id={id} title={a.title} />
        <DownloadButton kind="album" id={id} name={a.title} artworkUrl={a.artwork_url} />
        <EntryMoreButton libraryKey={`album:${id}`} title={a.title} />
      </ActionRow>
      <TrackList label={`Songs on ${a.title}`} tracks={a.tracks} showAlbum={false} showArtwork={false} numbering="track" onPlay={(i) => playTracks(a.tracks, i, context)} />
      {(a.release_date || a.label) && (
        <p className="mt-8 px-4 text-xs text-muted">
          {a.release_date && <span>{a.release_date}</span>}
          {a.label && <span className="block">℗ {a.label}</span>}
        </p>
      )}
    </Page>
  );
}

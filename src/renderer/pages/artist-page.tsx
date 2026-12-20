import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Artwork } from "@/components/artwork";
import { MediaCard, Shelf } from "@/components/media-card";
import { ActionRow, Page, PageError, PageSkeleton } from "@/components/page";
import { TrackList } from "@/components/track-list";
import { Button } from "@/components/ui";
import { playCollection } from "@/features/library/collections";
import { SaveToLibraryButton } from "@/features/library/library-entry";
import { playTracks, startRadio } from "@/features/player/actions";
import { artistsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import { useCollectionPlaying } from "./use-collection-playing";

export function ArtistPage({ id }: { id: string }) {
  const artist = useQuery({ queryKey: queryKeys.artist(id), queryFn: () => artistsApi.get(id) });
  const related = useQuery({ queryKey: ["artists", "related", id], queryFn: () => artistsApi.related(id, 12), staleTime: 5 * 60_000 });
  const [showAll, setShowAll] = useState(false);
  const { playing, current, toggle } = useCollectionPlaying("artist", id);
  if (artist.isPending) return <PageSkeleton />;
  if (artist.isError) return <PageError error={artist.error} onRetry={() => void artist.refetch()} what="This artist" />;
  const a = artist.data;
  const popular = a.tracks.slice(0, showAll ? 10 : 5);
  const context = { type: "artist", id };
  return (
    <Page label={a.name} className="pt-0">
      <header className="flex items-end gap-6 pb-4 pt-8">
        <Artwork src={a.artwork_url} size={512} round kind="person" className="size-[clamp(140px,18vw,220px)] shadow-2xl shadow-black/50" />
        <div className="min-w-0 pb-2">
          <p className="text-[13px] font-medium">Artist</p>
          <h1 className="mt-1 line-clamp-2 text-[clamp(2.5rem,6vw,5.5rem)] font-black leading-[1.02] tracking-tight">{a.name}</h1>
          <p className="mt-3 text-sm text-muted">
            {a.album_count} {a.album_count === 1 ? "album" : "albums"} · {a.track_count} {a.track_count === 1 ? "song" : "songs"}
          </p>
        </div>
      </header>
      <ActionRow
        playLabel={`Play ${a.name}`}
        playing={playing}
        disabled={a.tracks.length === 0}
        onPlay={() => (current ? toggle() : void playCollection("artist", id, a.name))}
        onShuffle={() => void playCollection("artist", id, a.name, { shuffle: true })}
      >
        <SaveToLibraryButton type="artist" id={id} title={a.name} />
        <Button size="sm" onClick={() => void startRadio("artist", id)}>
          Artist radio
        </Button>
      </ActionRow>
      {popular.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-3 px-1 text-xl font-bold tracking-tight">Popular</h2>
          <TrackList label={`Popular songs by ${a.name}`} tracks={popular} showAlbum={false} onPlay={(i) => playTracks(a.tracks.slice(0, 10), i, context)} />
          {a.tracks.length > 5 && (
            <Button variant="ghost" size="sm" className="ml-3 mt-2" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show less" : "See more"}
            </Button>
          )}
        </section>
      )}
      {a.albums.length > 0 && (
        <Shelf title="Discography">
          {a.albums.map((album) => (
            <MediaCard
              key={album.id}
              to={`/album/${album.id}`}
              title={album.title}
              subtitle={[album.year, album.album_type === "single" ? "Single" : album.album_type === "ep" ? "EP" : "Album"].filter(Boolean).join(" · ")}
              artwork={album.artwork_url}
              onPlay={() => void playCollection("album", album.id, album.title)}
              menu={{ kind: "album", id: album.id, title: album.title, artworkUrl: album.artwork_url }}
            />
          ))}
        </Shelf>
      )}
      {a.appears_on.length > 0 && (
        <Shelf title="Appears on">
          {a.appears_on.map((album) => (
            <MediaCard
              key={album.id}
              to={`/album/${album.id}`}
              title={album.title}
              subtitle={album.artist?.name}
              artwork={album.artwork_url}
              onPlay={() => void playCollection("album", album.id, album.title)}
              menu={{ kind: "album", id: album.id, title: album.title, artworkUrl: album.artwork_url, artist: album.artist }}
            />
          ))}
        </Shelf>
      )}
      {(related.data?.items.length ?? 0) > 0 && (
        <Shelf title="Fans also like">
          {related.data!.items.map((r) => (
            <MediaCard key={r.id} to={`/artist/${r.id}`} title={r.name} subtitle="Artist" artwork={r.artwork_url} round onPlay={() => void playCollection("artist", r.id, r.name)} menu={{ kind: "artist", id: r.id, title: r.name }} />
          ))}
        </Shelf>
      )}
      {a.biography && (
        <section className="mt-10 max-w-3xl px-1">
          <h2 className="mb-3 text-xl font-bold tracking-tight">About</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted" data-selectable>
            {a.biography}
          </p>
        </section>
      )}
    </Page>
  );
}

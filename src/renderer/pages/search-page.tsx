import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Artwork } from "@/components/artwork";
import { MediaCard, Shelf } from "@/components/media-card";
import { Page, PageError } from "@/components/page";
import { TrackList, ArtistLinks } from "@/components/track-list";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import { playCollection } from "@/features/library/collections";
import { playTracks } from "@/features/player/actions";
import { searchApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import { Link, navigate, splitPath, useLocation } from "@/router";

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function RecentSearches() {
  const queryClient = useQueryClient();
  const recent = useQuery({ queryKey: ["search", "recent"], queryFn: searchApi.recent, staleTime: 30_000 });
  const items = recent.data?.items ?? [];
  if (recent.isPending) return null;
  if (items.length === 0) {
    return <EmptyState title="Search your library" description="Find songs, albums and artists. Press Ctrl+K anywhere to search." />;
  }
  return (
    <section className="mt-4 max-w-xl">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xl font-bold tracking-tight">Recent searches</h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await searchApi.clearRecent();
            await queryClient.invalidateQueries({ queryKey: ["search", "recent"] });
          }}
        >
          Clear
        </Button>
      </div>
      <ul className="mt-2">
        {items.map((q) => (
          <li key={q}>
            <button type="button" className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left hover:bg-hover" onClick={() => navigate(`/search?q=${encodeURIComponent(q)}`)}>
              <Clock className="size-4 text-muted" aria-hidden />
              <span className="truncate">{q}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SearchPage() {
  const { search } = splitPath(useLocation());
  const q = (search.get("q") ?? "").trim();
  const debounced = useDebounced(q, 250);
  const queryClient = useQueryClient();
  const results = useQuery({ queryKey: queryKeys.search(debounced), queryFn: ({ signal }) => searchApi.search(debounced, 20, signal), enabled: debounced.length > 0, placeholderData: (prev) => prev });

  const remember = () => {
    if (!debounced) return;
    void searchApi.addRecent(debounced).then(() => queryClient.invalidateQueries({ queryKey: ["search", "recent"] }));
  };

  if (!q) {
    return (
      <Page label="Search">
        <RecentSearches />
      </Page>
    );
  }
  if (results.isError) return <PageError error={results.error} onRetry={() => void results.refetch()} what="Search results" />;
  if (!results.data) {
    return (
      <Page label="Search">
        <div className="grid gap-3 pt-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      </Page>
    );
  }
  const { tracks, albums, artists } = results.data;
  if (tracks.length === 0 && albums.length === 0 && artists.length === 0) {
    return (
      <Page label="Search">
        <EmptyState icon={<X />} title={`No results for “${q}”`} description="Check the spelling, or try fewer or different words." />
      </Page>
    );
  }
  const context = { type: "search", id: null };
  type Top = { title: string; kind: string; artwork: string | null; round: boolean; route: string; play: () => unknown };
  const artistTop = (a: (typeof artists)[number]): Top => ({ title: a.name, kind: "Artist", artwork: a.artwork_url, round: true, route: `/artist/${a.id}`, play: () => playCollection("artist", a.id, a.name) });
  const albumTop = (a: (typeof albums)[number]): Top => ({
    title: a.title,
    kind: a.artist ? `Album · ${a.artist.name}` : "Album",
    artwork: a.artwork_url,
    round: false,
    route: `/album/${a.id}`,
    play: () => playCollection("album", a.id, a.title),
  });
  // The server's best result (what's named exactly that, or what you play most); servers without one: an artist,
  // otherwise an album.
  const pick = results.data.top;
  const pickedTrack = pick?.kind === "track" ? tracks.findIndex((t) => t.id === pick.id) : -1;
  const pickedAlbum = pick?.kind === "album" ? albums.find((a) => a.id === pick.id) : undefined;
  const pickedArtist = pick?.kind === "artist" ? artists.find((a) => a.id === pick.id) : undefined;
  const song = tracks[pickedTrack];
  const top: Top | null = song
    ? {
        title: song.title,
        kind: `Song · ${song.artists.map((a) => a.name).join(", ")}`,
        artwork: song.artwork_url,
        round: false,
        route: song.album ? `/album/${song.album.id}` : song.artists[0] ? `/artist/${song.artists[0].id}` : `/search?q=${encodeURIComponent(q)}`,
        play: () => playTracks(tracks, pickedTrack, context),
      }
    : pickedAlbum
      ? albumTop(pickedAlbum)
      : pickedArtist
        ? artistTop(pickedArtist)
        : artists[0]
          ? artistTop(artists[0])
          : albums[0]
            ? albumTop(albums[0])
            : null;
  return (
    <Page label={`Search results for ${q}`}>
      <div className={top && tracks.length > 0 ? "grid gap-6 pt-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "grid gap-6 pt-2"}>
        {top && (
          <section>
            <h2 className="mb-3 px-1 text-xl font-bold tracking-tight">Top result</h2>
            <div className="group relative max-w-xl rounded-lg bg-white/[0.06] p-5 transition-colors hover:bg-white/[0.11]">
              <Artwork src={top.artwork} size={256} round={top.round} kind={top.round ? "person" : "music"} className="size-24 shadow-lg shadow-black/40" />
              <Link to={top.route} onClick={remember} className="mt-5 block truncate text-3xl font-bold after:absolute after:inset-0 after:content-['']">
                {top.title}
              </Link>
              <p className="mt-1 truncate text-sm text-muted">{top.kind}</p>
              <button
                type="button"
                aria-label={`Play ${top.title}`}
                onClick={() => {
                  remember();
                  void top.play();
                }}
                className="absolute bottom-5 right-5 z-10 grid size-12 place-items-center rounded-full bg-brand text-brand-fg opacity-0 shadow-xl shadow-black/50 transition-opacity hover:bg-brand-hover group-hover:opacity-100 focus-visible:opacity-100"
              >
                <Play className="size-5 translate-x-px" fill="currentColor" aria-hidden />
              </button>
            </div>
          </section>
        )}
        {tracks.length > 0 && (
          <section className="min-w-0">
            <h2 className="mb-1 px-1 text-xl font-bold tracking-tight">Songs</h2>
            <TrackList
              label="Songs"
              tracks={tracks.slice(0, 5)}
              showAlbum={false}
              onPlay={(i) => {
                remember();
                playTracks(tracks, i, context);
              }}
            />
          </section>
        )}
      </div>
      {artists.length > 0 && (
        <Shelf title="Artists">
          {artists.slice(0, 12).map((a) => (
            <MediaCard key={a.id} to={`/artist/${a.id}`} title={a.name} subtitle="Artist" artwork={a.artwork_url} round onPlay={() => void playCollection("artist", a.id, a.name)} menu={{ kind: "artist", id: a.id, title: a.name }} />
          ))}
        </Shelf>
      )}
      {albums.length > 0 && (
        <Shelf title="Albums">
          {albums.slice(0, 12).map((album) => (
            <MediaCard
              key={album.id}
              to={`/album/${album.id}`}
              title={album.title}
              subtitle={album.artist ? <ArtistLinks artists={[album.artist]} /> : undefined}
              artwork={album.artwork_url}
              onPlay={() => void playCollection("album", album.id, album.title)}
              menu={{ kind: "album", id: album.id, title: album.title, artworkUrl: album.artwork_url, artist: album.artist }}
            />
          ))}
        </Shelf>
      )}
      {tracks.length > 5 && (
        <section className="mt-8">
          <h2 className="mb-1 px-1 text-xl font-bold tracking-tight">More songs</h2>
          <TrackList label="More songs" tracks={tracks.slice(5)} onPlay={(i) => playTracks(tracks, i + 5, context)} />
        </section>
      )}
    </Page>
  );
}

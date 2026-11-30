import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Artwork } from "@/components/artwork";
import { ArtistLinks } from "@/components/track-list";
import { Button, Spinner } from "@/components/ui";
import { addToPlaylist } from "@/features/player/actions";
import { searchApi } from "@/lib/api/endpoints";

/**
 * "Let's find something for your playlist": search your library and add songs without leaving the playlist.
 * Open by itself under an empty playlist; otherwise behind "Find more".
 */
export function PlaylistFinder({ playlistId, playlistName, trackIds, startOpen }: { playlistId: string; playlistName: string; trackIds: string[]; startOpen: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(startOpen);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  const results = useQuery({
    queryKey: ["search", "playlist-finder", query],
    queryFn: ({ signal }) => searchApi.search(query, 10, signal),
    enabled: open && query.length > 0,
    staleTime: 30_000,
  });
  const inPlaylist = new Set(trackIds);

  if (!open) {
    return (
      <div className="mt-8 flex justify-end">
        <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-muted hover:text-fg">
          Find more
        </button>
      </div>
    );
  }

  return (
    <section className="mt-10 border-t border-line pt-6" aria-label="Find songs for this playlist">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Let’s find something for your playlist</h2>
          <label className="mt-4 flex h-10 w-[min(380px,100%)] items-center gap-2 rounded-md bg-white/[0.07] px-3 focus-within:ring-2 focus-within:ring-white/30">
            <Search className="size-4 shrink-0 text-muted" aria-hidden />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search for songs"
              aria-label="Search for songs to add"
              className="min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
            />
          </label>
        </div>
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-full text-muted hover:bg-hover hover:text-fg">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="mt-4">
        {query && results.isFetching && !results.data && <Spinner label="Searching" />}
        {results.isError && <p className="text-sm text-muted">Search isn’t available right now.</p>}
        {results.data && results.data.tracks.length === 0 && <p className="text-sm text-muted">No songs match “{query}”.</p>}
        {results.data && results.data.tracks.length > 0 && (
          <ul className="grid">
            {results.data.tracks.map((track) => {
              const added = inPlaylist.has(track.id);
              return (
                <li key={track.id} className="grid h-14 grid-cols-[minmax(0,4fr)_minmax(0,3fr)_auto] items-center gap-4 rounded-md px-2 hover:bg-hover">
                  <div className="flex min-w-0 items-center gap-3">
                    <Artwork src={track.artwork_url} size={64} className="size-10" />
                    <div className="grid min-w-0">
                      <span className="truncate text-[15px] text-fg">{track.title}</span>
                      <ArtistLinks artists={track.artists} className="text-[13px] text-muted" />
                    </div>
                  </div>
                  <span className="truncate text-[13px] text-muted">{track.album?.title}</span>
                  {added ? (
                    <span className="flex items-center gap-1 px-3 text-[13px] text-muted">
                      <Check className="size-4" aria-hidden /> Added
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      busy={adding === track.id}
                      aria-label={`Add ${track.title}`}
                      onClick={async () => {
                        setAdding(track.id);
                        await addToPlaylist(playlistId, playlistName, [track.id], queryClient);
                        setAdding(null);
                      }}
                    >
                      Add
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

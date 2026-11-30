import { useQuery } from "@tanstack/react-query";
import { Download, Heart, Library, Pin, Play } from "lucide-react";
import { useState } from "react";
import { Artwork, CoverGrid } from "@/components/artwork";
import { Skeleton } from "@/components/ui";
import { workspaceApi } from "@/lib/api/endpoints";
import type { LibraryEntry } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { entryRoute, playCollection } from "@/features/library/collections";
import { useOffline } from "@/features/offline/use-offline";
import { Link, splitPath, useLocation } from "@/router";

type Filter = "all" | "playlist" | "album" | "artist";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "playlist", label: "Playlists" },
  { value: "album", label: "Albums" },
  { value: "artist", label: "Artists" },
];

function kindLabel(entry: LibraryEntry): string {
  switch (entry.kind) {
    case "liked":
      return "Playlist";
    case "playlist":
    case "smart_playlist":
      return entry.creator ? `Playlist · ${entry.creator}` : "Playlist";
    case "album":
      return entry.subtitle ? `Album · ${entry.subtitle}` : "Album";
    case "artist":
      return "Artist";
    default:
      return entry.subtitle ?? "";
  }
}

function EntryRow({ entry, active }: { entry: LibraryEntry; active: boolean }) {
  const route = entryRoute(entry)!;
  const round = entry.kind === "artist";
  return (
    <li className="group relative">
      <Link
        to={route}
        aria-current={active ? "page" : undefined}
        className={cn("flex items-center gap-3 rounded-md p-2 hover:bg-hover", active && "bg-active hover:bg-active")}
      >
        <div className="relative">
          {entry.kind === "liked" ? (
            <div className="grid size-12 place-items-center rounded-md bg-gradient-to-br from-brand to-[#8f2e0e] text-white">
              <Heart className="size-5" fill="currentColor" aria-hidden />
            </div>
          ) : entry.cover_urls.length >= 4 ? (
            <CoverGrid urls={entry.cover_urls} fallback={entry.artwork_url} className="size-12" />
          ) : (
            <Artwork src={entry.artwork_url ?? entry.cover_urls[0]} size={128} round={round} kind={round ? "person" : "music"} className="size-12" />
          )}
        </div>
        <div className="grid min-w-0">
          <span className={cn("truncate text-[15px]", active ? "text-brand" : "text-fg")}>{entry.title}</span>
          <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
            {entry.pinned && <Pin className="size-3 shrink-0 rotate-45 text-brand" fill="currentColor" aria-label="Pinned" />}
            <span className="truncate">{kindLabel(entry)}</span>
          </span>
        </div>
      </Link>
      <button
        type="button"
        aria-label={`Play ${entry.title}`}
        onClick={() => void playCollection(entry.kind, entry.id, entry.title)}
        className="absolute left-2 top-2 grid size-12 place-items-center rounded-md bg-black/50 text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
      >
        <Play className="size-5" fill="currentColor" aria-hidden />
      </button>
    </li>
  );
}

/** Your Library: liked songs, playlists, saved albums and artists, as on the server (pins and order included). */
export function Sidebar() {
  const [filter, setFilter] = useState<Filter>("all");
  const { pathname } = splitPath(useLocation());
  const { offline } = useOffline();
  const library = useQuery({
    queryKey: ["workspace", "library", "sidebar"],
    queryFn: () => workspaceApi.library({ filter: "all", sort: "custom" }),
    staleTime: 30_000,
    enabled: !offline,
  });
  const entries = (library.data?.items ?? []).filter((e) => entryRoute(e) && !e.hidden);
  const shown = filter === "all" ? entries : entries.filter((e) => (filter === "playlist" ? e.kind === "playlist" || e.kind === "smart_playlist" || e.kind === "liked" : e.kind === filter));

  return (
    <aside className="flex min-h-0 flex-1 flex-col rounded-panel bg-panel" aria-label="Your Library">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <Link to="/library" className="flex items-center gap-2.5 font-semibold text-muted hover:text-fg">
          <Library className="size-6" aria-hidden />
          Your Library
        </Link>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pb-2" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(filter === f.value ? "all" : f.value)}
            className={cn(
              "h-8 rounded-full px-3 text-[13px] font-medium transition-colors",
              filter === f.value ? "bg-fg text-panel" : "bg-raised text-fg hover:bg-hover",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <ul>
          <li>
            <Link
              to="/downloads"
              aria-current={pathname === "/downloads" ? "page" : undefined}
              className={cn("flex items-center gap-3 rounded-md p-2 hover:bg-hover", pathname === "/downloads" && "bg-active")}
            >
              <div className="grid size-12 place-items-center rounded-md bg-raised text-brand">
                <Download className="size-5" aria-hidden />
              </div>
              <div className="grid min-w-0">
                <span className={cn("truncate text-[15px]", pathname === "/downloads" ? "text-brand" : "text-fg")}>Downloads</span>
                <span className="truncate text-[13px] text-muted">On this computer</span>
              </div>
            </Link>
          </li>
          {library.isPending && !offline
            ? Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex items-center gap-3 p-2">
                  <Skeleton className="size-12" />
                  <div className="grid flex-1 gap-2">
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </li>
              ))
            : shown.map((entry) => <EntryRow key={entry.key} entry={entry} active={pathname === entryRoute(entry)} />)}
        </ul>
        {library.isError && !offline && <p className="px-2 py-3 text-[13px] text-muted">Your library couldn’t be loaded.</p>}
      </nav>
    </aside>
  );
}

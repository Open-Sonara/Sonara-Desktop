import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MediaCard } from "@/components/media-card";
import { Page, PageError } from "@/components/page";
import { PageTitle, Skeleton } from "@/components/ui";
import { entryRoute, playCollection } from "@/features/library/collections";
import { EntryContextMenu } from "@/features/library/entry-menu";
import { workspaceApi } from "@/lib/api/endpoints";
import type { LibraryFilter } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const FILTERS: { value: LibraryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "playlists", label: "Playlists" },
  { value: "albums", label: "Albums" },
  { value: "artists", label: "Artists" },
];

/** Your Library as a grid of covers. */
export function LibraryPage() {
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const library = useQuery({ queryKey: ["workspace", "library", "page", filter], queryFn: () => workspaceApi.library({ filter, sort: "recent_played" }), staleTime: 30_000 });
  const entries = (library.data?.items ?? []).filter((e) => entryRoute(e) && !e.hidden);
  const folders = (library.data?.items ?? []).filter((e) => e.kind === "folder");
  return (
    <Page label="Your Library">
      <PageTitle className="px-1 pt-4">Your Library</PageTitle>
      <div className="mt-4 flex gap-2 px-1" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={cn("h-8 rounded-full px-3 text-[13px] font-medium", filter === f.value ? "bg-fg text-panel" : "bg-raised hover:bg-hover")}
          >
            {f.label}
          </button>
        ))}
      </div>
      {library.isError ? (
        <PageError error={library.error} onRetry={() => void library.refetch()} what="Your library" />
      ) : library.isPending ? (
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-4">
          {Array.from({ length: 10 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">
          {entries.map((e) => (
            <EntryContextMenu key={e.key} entry={e} folders={folders} topLevel={!e.folder_id}>
              <div>
                <MediaCard
                  to={entryRoute(e)!}
                  title={e.title}
                  subtitle={e.subtitle ?? e.creator ?? (e.kind === "artist" ? "Artist" : undefined)}
                  artwork={e.artwork_url}
                  covers={e.cover_urls}
                  round={e.kind === "artist"}
                  onPlay={() => void playCollection(e.kind, e.id, e.title)}
                />
              </div>
            </EntryContextMenu>
          ))}
        </div>
      )}
    </Page>
  );
}

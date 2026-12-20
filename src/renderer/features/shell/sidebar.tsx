import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Download, Folder, FolderOpen, Heart, History, Library, ListMusic, Minus, Pin, Play, Plus } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useMemo, useState, type DragEvent } from "react";
import { Artwork, CoverGrid } from "@/components/artwork";
import { menuContent, menuItem } from "@/components/track-menu";
import { IconButton, Skeleton } from "@/components/ui";
import { entryRoute, playCollection } from "@/features/library/collections";
import { EntryContextMenu } from "@/features/library/entry-menu";
import { addDivider, moveEntry, useLibraryDialog } from "@/features/library/library-actions";
import { LIBRARY_KEY } from "@/features/library/library-entry";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { useOffline } from "@/features/offline/use-offline";
import { droppedTrackIds, isTrackDrag } from "@/features/library/track-drag";
import { addToPlaylist, setLikedMany } from "@/features/player/actions";
import { FROM_LIBRARY } from "@/features/player/play-source";
import { playlistsApi, workspaceApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import type { LibraryEntry, LibraryMove } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { safeStorage } from "@/lib/utils/safe-storage";
import { Link, splitPath, useLocation } from "@/router";

type Filter = "all" | "playlist" | "album" | "artist";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "playlist", label: "Playlists" },
  { value: "album", label: "Albums" },
  { value: "artist", label: "Artists" },
];

const OPEN_FOLDERS_KEY = "sonara.desktop.open-folders";

function kindLabel(entry: LibraryEntry): string {
  switch (entry.kind) {
    case "liked":
      return entry.track_count != null ? `Playlist · ${entry.track_count} songs` : "Playlist";
    case "playlist":
    case "smart_playlist":
      return entry.subtitle ?? (entry.creator ? `Playlist · ${entry.creator}` : "Playlist");
    case "album":
      return entry.subtitle ?? "Album";
    case "artist":
      return entry.subtitle ?? "Artist";
    case "folder":
      return "Folder";
    default:
      return entry.subtitle ?? "";
  }
}

function readOpenFolders(): Set<string> {
  try {
    return new Set(JSON.parse(safeStorage.getItem(OPEN_FOLDERS_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

type DropPlace = "before" | "after" | "into";

interface DragState {
  dragging: LibraryEntry | null;
  over: { key: string; place: DropPlace } | null;
}

function EntryCover({ entry }: { entry: LibraryEntry }) {
  if (entry.kind === "liked") {
    return (
      <div className="grid size-12 shrink-0 place-items-center rounded-md bg-gradient-to-br from-brand to-[#8f2e0e] text-white compact:size-8">
        <Heart className="size-5" fill="currentColor" aria-hidden />
      </div>
    );
  }
  if (entry.kind === "folder") {
    return (
      <div className="grid size-12 shrink-0 place-items-center rounded-md bg-raised text-muted compact:size-8">
        <Folder className="size-5" aria-hidden />
      </div>
    );
  }
  if (entry.cover_urls.length >= 4) return <CoverGrid urls={entry.cover_urls} artwork={entry.artwork_url} className="size-12 compact:size-8" />;
  const round = entry.kind === "artist";
  return <Artwork src={entry.artwork_url ?? entry.cover_urls[0]} size={128} round={round} kind={round ? "person" : "music"} className="size-12 compact:size-8" />;
}

/** Your Library: liked songs, playlists and folders, saved albums and artists, dividers — as on the server, editable. */
export function Sidebar() {
  const queryClient = useQueryClient();
  const openDialog = useLibraryDialog((s) => s.open);
  const [filter, setFilter] = useState<Filter>("all");
  const [openFolders, setOpenFolders] = useState(readOpenFolders);
  const [drag, setDrag] = useState<DragState>({ dragging: null, over: null });
  const compact = useAppPrefs((s) => s.compactLibrary);
  const { pathname } = splitPath(useLocation());
  const { offline } = useOffline();
  const library = useQuery({
    queryKey: LIBRARY_KEY,
    queryFn: () => workspaceApi.library({ filter: "all", sort: "custom" }),
    staleTime: 30_000,
    enabled: !offline,
  });

  // Playlists you may add songs to: songs dragged from a list can be dropped on them (and on Liked Songs).
  const playlists = useQuery({ queryKey: queryKeys.playlists, queryFn: playlistsApi.list, staleTime: 60_000, enabled: !offline });
  const addable = useMemo(() => new Set((playlists.data?.playlists ?? []).filter((p) => p.access?.can_add ?? p.is_owner).map((p) => p.id)), [playlists.data]);
  const acceptsTracks = (entry: LibraryEntry) => entry.kind === "liked" || (entry.kind === "playlist" && entry.id !== null && addable.has(entry.id));
  const dropTracks = (entry: LibraryEntry, trackIds: string[]) => {
    if (trackIds.length === 0) return;
    if (entry.kind === "liked") {
      void setLikedMany(
        trackIds.map((id) => ({ id })),
        true,
        { notify: true },
      );
    } else if (entry.id) void addToPlaylist(entry.id, entry.title, trackIds, queryClient);
  };

  const entries = useMemo(() => (library.data?.items ?? []).filter((e) => !e.hidden && (entryRoute(e) || e.kind === "folder" || e.kind === "divider")), [library.data]);
  const folders = useMemo(() => entries.filter((e) => e.kind === "folder"), [entries]);
  const children = useMemo(() => {
    const map = new Map<string, LibraryEntry[]>();
    for (const e of entries) if (e.folder_id) map.set(e.folder_id, [...(map.get(e.folder_id) ?? []), e]);
    return map;
  }, [entries]);
  const filtering = filter !== "all";
  const matches = (e: LibraryEntry) => (filter === "playlist" ? e.kind === "playlist" || e.kind === "smart_playlist" || e.kind === "liked" : e.kind === filter);

  const toggleFolder = (id: string) => {
    const next = new Set(openFolders);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpenFolders(next);
    safeStorage.setItem(OPEN_FOLDERS_KEY, JSON.stringify([...next]));
  };

  // Drag and drop: above or below another entry, or into a folder (your own playlists and folders).
  const placeFor = (event: DragEvent, target: LibraryEntry): DropPlace => {
    const rect = event.currentTarget.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    const dragged = drag.dragging;
    const canGoInto = target.kind === "folder" && dragged && dragged.key !== target.key && dragged.actions.includes("move") && dragged.kind !== "divider";
    if (canGoInto && y > 0.25 && y < 0.75) return "into";
    return y < 0.5 ? "before" : "after";
  };
  const drop = (target: LibraryEntry, place: DropPlace) => {
    const dragged = drag.dragging;
    setDrag({ dragging: null, over: null });
    if (!dragged || dragged.key === target.key) return;
    let move: LibraryMove;
    if (place === "into") move = { key: dragged.key, folder_id: target.id };
    else {
      move = { key: dragged.key, [place]: target.key };
      // Into or out of a folder, and into or out of the pins, follow the entry it's dropped next to.
      if ((dragged.folder_id ?? null) !== (target.folder_id ?? null) && dragged.actions.includes("move") && dragged.kind !== "divider") move.folder_id = target.folder_id ?? null;
      if (dragged.pinned !== target.pinned && dragged.kind !== "divider") move.pinned = target.pinned;
    }
    void moveEntry(queryClient, move);
  };

  const renderEntry = (entry: LibraryEntry, depth: number) => {
    const over = drag.over?.key === entry.key ? drag.over.place : null;
    const dnd = {
      draggable: !filtering,
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", entry.title);
        setDrag({ dragging: entry, over: null });
      },
      onDragEnd: () => setDrag({ dragging: null, over: null }),
      onDragOver: (event: DragEvent) => {
        if (isTrackDrag(event)) {
          if (!acceptsTracks(entry)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          if (drag.over?.key !== entry.key || drag.over.place !== "into") setDrag((d) => ({ ...d, over: { key: entry.key, place: "into" } }));
          return;
        }
        if (!drag.dragging || drag.dragging.key === entry.key) return;
        event.preventDefault();
        const place = placeFor(event, entry);
        if (drag.over?.key !== entry.key || drag.over.place !== place) setDrag((d) => ({ ...d, over: { key: entry.key, place } }));
      },
      onDragLeave: (event: DragEvent) => {
        if (drag.over?.key === entry.key && !event.currentTarget.contains(event.relatedTarget as Node | null)) setDrag((d) => ({ ...d, over: null }));
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        if (isTrackDrag(event)) {
          setDrag({ dragging: null, over: null });
          if (acceptsTracks(entry)) dropTracks(entry, droppedTrackIds(event));
          return;
        }
        drop(entry, placeFor(event, entry));
      },
    };
    const indicator = over && over !== "into" && (
      <span aria-hidden className={cn("pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-brand", over === "before" ? "-top-px" : "-bottom-px")} />
    );

    if (entry.kind === "divider") {
      return (
        <EntryContextMenu key={entry.key} entry={entry} folders={folders} topLevel>
          <li {...dnd} className="relative px-2 py-2" aria-label="Divider">
            <div className="h-px bg-line" />
            {indicator}
          </li>
        </EntryContextMenu>
      );
    }

    if (entry.kind === "folder") {
      const open = openFolders.has(entry.id!);
      const inside = children.get(entry.id!) ?? [];
      return (
        <li key={entry.key} className="relative">
          <EntryContextMenu entry={entry} folders={folders} topLevel={depth === 0}>
            <button
              type="button"
              {...dnd}
              aria-expanded={open}
              onClick={() => toggleFolder(entry.id!)}
              className={cn("relative flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-hover compact:py-1", over === "into" && "bg-active ring-1 ring-brand")}
              style={{ paddingLeft: 8 + depth * 16 }}
            >
              <div className="grid size-12 shrink-0 place-items-center rounded-md bg-raised text-muted compact:size-8">{open ? <FolderOpen className="size-5" aria-hidden /> : <Folder className="size-5" aria-hidden />}</div>
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-[15px] text-fg">{entry.title}</span>
                <span className="truncate text-[13px] text-muted">
                  Folder · {inside.length} {inside.length === 1 ? "item" : "items"}
                </span>
              </span>
              <ChevronRight className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-90")} aria-hidden />
              {indicator}
            </button>
          </EntryContextMenu>
          {open && (
            <ul>
              {inside.length === 0 ? (
                <li className="py-2 text-[13px] text-muted" style={{ paddingLeft: 24 + (depth + 1) * 16 }}>
                  Empty. Drag playlists here.
                </li>
              ) : (
                inside.map((child) => renderEntry(child, depth + 1))
              )}
            </ul>
          )}
        </li>
      );
    }

    const route = entryRoute(entry)!;
    const active = pathname === route;
    const playable = entry.actions.includes("play");
    return (
      <EntryContextMenu key={entry.key} entry={entry} folders={folders} topLevel={depth === 0}>
        <li {...dnd} className="group relative">
          {/* A click opens it; a double-click plays it too. */}
          <Link
            to={route}
            draggable={false}
            aria-current={active ? "page" : undefined}
            onDoubleClick={playable ? () => void playCollection(entry.kind, entry.id, entry.title, { source: FROM_LIBRARY }) : undefined}
            className={cn("flex select-none items-center gap-3 rounded-md p-2 hover:bg-hover compact:py-1", active && "bg-active hover:bg-active", over === "into" && "bg-active ring-1 ring-brand")}
            style={{ paddingLeft: 8 + depth * 16 }}
          >
            <EntryCover entry={entry} />
            <div className="grid min-w-0">
              <span className={cn("truncate text-[15px]", active ? "text-brand" : "text-fg")}>{entry.title}</span>
              <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
                {entry.pinned && <Pin className="size-3 shrink-0 rotate-45 text-brand" fill="currentColor" aria-label="Pinned" />}
                <span className="truncate">{kindLabel(entry)}</span>
              </span>
            </div>
          </Link>
          {playable && (
            <button
              type="button"
              aria-label={`Play ${entry.title}`}
              onClick={() => void playCollection(entry.kind, entry.id, entry.title, { source: FROM_LIBRARY })}
              className="absolute top-2 grid size-12 place-items-center rounded-md bg-black/50 text-white opacity-0 compact:top-1 compact:size-8 group-hover:opacity-100 focus-visible:opacity-100"
              style={{ left: 8 + depth * 16 }}
            >
              <Play className="size-5" fill="currentColor" aria-hidden />
            </button>
          )}
          {indicator}
        </li>
      </EntryContextMenu>
    );
  };

  const top = filtering ? entries.filter((e) => e.kind !== "divider" && e.kind !== "folder" && matches(e)) : entries.filter((e) => !e.folder_id);

  return (
    <aside className={cn("flex min-h-0 flex-1 flex-col rounded-panel bg-panel", compact && "library-compact")} aria-label="Your Library">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
        <Link to="/library" className="flex items-center gap-2.5 font-semibold text-muted hover:text-fg">
          <Library className="size-6" aria-hidden />
          Your Library
        </Link>
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <IconButton label="Create" tooltip="Create a playlist, folder or divider" size="sm" disabled={offline} className="bg-raised hover:bg-hover">
              <Plus className="size-[18px]" aria-hidden />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className={menuContent} align="end" sideOffset={6}>
              <DropdownMenu.Item className={menuItem} onSelect={() => openDialog({ kind: "create-playlist" })}>
                <ListMusic className="size-4" aria-hidden /> Playlist
              </DropdownMenu.Item>
              <DropdownMenu.Item className={menuItem} onSelect={() => openDialog({ kind: "create-folder" })}>
                <Folder className="size-4" aria-hidden /> Folder
              </DropdownMenu.Item>
              <DropdownMenu.Item className={menuItem} onSelect={() => void addDivider(queryClient)}>
                <Minus className="size-4" aria-hidden /> Divider
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pb-2" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(filter === f.value ? "all" : f.value)}
            className={cn("h-8 rounded-full px-3 text-[13px] font-medium transition-colors", filter === f.value ? "bg-fg text-panel" : "bg-raised text-fg hover:bg-hover")}
          >
            {f.label}
          </button>
        ))}
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" onDragLeave={(e) => e.currentTarget === e.target && setDrag((d) => ({ ...d, over: null }))}>
        <ul>
          <li>
            <Link
              to="/downloads"
              aria-current={pathname === "/downloads" ? "page" : undefined}
              className={cn("flex items-center gap-3 rounded-md p-2 hover:bg-hover compact:py-1", pathname === "/downloads" && "bg-active")}
            >
              <div className="grid size-12 place-items-center rounded-md bg-raised text-brand compact:size-8">
                <Download className="size-5" aria-hidden />
              </div>
              <div className="grid min-w-0">
                <span className={cn("truncate text-[15px]", pathname === "/downloads" ? "text-brand" : "text-fg")}>Downloads</span>
                <span className="truncate text-[13px] text-muted">On this computer</span>
              </div>
            </Link>
          </li>
          <li>
            <Link
              to="/history"
              aria-current={pathname === "/history" ? "page" : undefined}
              className={cn("flex items-center gap-3 rounded-md p-2 hover:bg-hover compact:py-1", pathname === "/history" && "bg-active")}
            >
              <div className="grid size-12 place-items-center rounded-md bg-raised text-brand compact:size-8">
                <History className="size-5" aria-hidden />
              </div>
              <div className="grid min-w-0">
                <span className={cn("truncate text-[15px]", pathname === "/history" ? "text-brand" : "text-fg")}>Listening history</span>
                <span className="truncate text-[13px] text-muted">Recently played</span>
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
            : top.map((entry) => renderEntry(entry, 0))}
        </ul>
        {library.isError && !offline && <p className="px-2 py-3 text-[13px] text-muted">Your library couldn’t be loaded.</p>}
        {library.isSuccess && entries.length <= 1 && (
          <div className="mx-2 mt-3 rounded-lg bg-raised p-4">
            <p className="font-semibold">Create your first playlist</p>
            <p className="mt-1 text-[13px] text-muted">Keep the songs you love together, and download them for offline listening.</p>
            <button type="button" onClick={() => openDialog({ kind: "create-playlist" })} className="mt-3 h-8 rounded-full bg-fg px-4 text-[13px] font-semibold text-panel hover:scale-105">
              Create playlist
            </button>
          </div>
        )}
      </nav>
    </aside>
  );
}

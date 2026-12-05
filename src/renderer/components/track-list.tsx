import { AlertTriangle, CircleArrowDown, CircleSlash, Clock, Clock3, Heart, Loader2, MoreHorizontal, Music2, Pause, Play, SquarePlay, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import type { ApiTrack } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { setLiked } from "@/features/player/actions";
import { Link } from "@/router";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";
import { useTrackLiked } from "@/stores/likes-store";
import { useAppPrefs } from "@/features/settings/app-prefs";
import type { PendingSong } from "@/features/library/pending-songs";
import { useDownloads } from "@/features/offline/use-offline";
import type { TrackDownload } from "@/desktop/api";
import { isTrackDrag, startTrackDrag } from "@/features/library/track-drag";
import { Artwork } from "./artwork";
import { TrackContextMenu, TrackDropdown, menuItem, type MenuKit } from "./track-menu";
import { clickSelection, noSelection, remapSelection, selectAll, selectedRows, type Selection } from "./track-selection";

export function ArtistLinks({ artists, className }: { artists: { id: string; name: string }[]; className?: string }) {
  return (
    <span className={cn("truncate", className)}>
      {artists.map((a, i) => (
        <Fragment key={a.id}>
          {i > 0 && ", "}
          <Link to={`/artist/${a.id}`} className="hover:text-fg hover:underline">
            {a.name}
          </Link>
        </Fragment>
      ))}
    </span>
  );
}

function LikeButton({ track }: { track: ApiTrack }) {
  const liked = useTrackLiked(track.id, track.liked ?? false);
  return (
    <button
      type="button"
      aria-label={liked ? `Remove ${track.title} from Liked Songs` : `Save ${track.title} to Liked Songs`}
      aria-pressed={liked}
      onClick={() => void setLiked(track.id, !liked, track.title)}
      className={cn("grid size-8 place-items-center rounded-full", liked ? "text-brand" : "text-muted opacity-0 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100")}
    >
      <Heart className="size-4" fill={liked ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}

export interface TrackListProps {
  tracks: ApiTrack[];
  /** Plays the list from this row. */
  onPlay: (index: number) => void;
  showAlbum?: boolean;
  showArtwork?: boolean;
  /** Numbers instead of positions (an album shows track numbers). */
  numbering?: "index" | "track";
  /** Songs can be removed (a playlist you may edit): a menu item named `removeLabel`, and Delete for the selection. */
  onRemove?: (indexes: number[]) => void;
  removeLabel?: string;
  /** Rows can be dragged to a new place (a playlist you may reorder): the rows at `from` go before or after `to`. */
  onMove?: (from: number[], to: number, place: "before" | "after") => void;
  /** Songs that can’t play yet (not in the library, downloading), greyed out in their place. */
  pending?: readonly PendingSong[];
  /** Removes a pending song’s slot from the playlist. */
  onRemovePending?: (song: PendingSong) => void;
  /** Each row's identity (a playlist entry's id) when a song can be in the list twice; the track's id otherwise. */
  rowKeys?: readonly string[];
  /** A column of its own before the duration (when each song played, in the listening history). */
  meta?: { label: string; cell: (index: number) => ReactNode };
  label: string;
}

type Over = { index: number; place: "before" | "after" } | null;

/**
 * Rows of tracks: double-click (or Enter, or the play button) plays from there; right-click opens the track menu.
 * Click selects a song, Ctrl+click adds or removes one, Shift+click selects a range, Ctrl+A all of them; the menu,
 * dragging and Delete then act on every selected song. Esc or a click elsewhere clears the selection.
 */
export function TrackList({
  tracks,
  onPlay,
  showAlbum = true,
  showArtwork = true,
  numbering = "index",
  onRemove,
  removeLabel = "Remove",
  onMove,
  pending = [],
  onRemovePending,
  meta,
  rowKeys,
  label,
}: TrackListProps) {
  const currentId = usePlayerStore((s) => selectCurrentEntry(s)?.track.id ?? null);
  const playing = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const allowExplicit = useAppPrefs((s) => s.allowExplicit);
  const musicVideos = useAppPrefs((s) => s.musicVideos);
  const table = useRef<HTMLDivElement>(null);

  // When the list changes (a move, a filter, more loaded), the same songs stay selected where they are now, so a
  // moved selection can be moved again; a click elsewhere or Esc clears it.
  const listKey = useMemo(() => (rowKeys ?? tracks.map((t) => t.id)).join(","), [rowKeys, tracks]);
  const [selection, setSelection] = useState<Selection>(noSelection);
  const [selectionFor, setSelectionFor] = useState(listKey);
  if (selectionFor !== listKey) {
    setSelectionFor(listKey);
    setSelection(remapSelection(selection, selectionFor.split(","), listKey.split(",")));
  }
  const selected = selectedRows(selection);
  const selectedTracks = selected.map((i) => tracks[i]).filter((t): t is ApiTrack => Boolean(t));
  const many = selected.length > 1;
  const selectOnly = (index: number) => setSelection({ rows: new Set([index]), anchor: index });
  // The rows an action on `index` is for: every selected song when it's one of them, otherwise just that one.
  const rowsFor = (index: number) => (many && selection.rows.has(index) ? selected : [index]);

  // A click outside the list (but not in its menus or dialogs) clears the selection.
  const hasSelection = selection.rows.size > 0;
  useEffect(() => {
    if (!hasSelection) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || table.current?.contains(target)) return;
      if (target.closest('[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]')) return;
      setSelection(noSelection);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [hasSelection]);

  const removeItem = (indexes: number[]) =>
    onRemove
      ? (kit: MenuKit) => (
          <kit.Item className={menuItem} onSelect={() => onRemove(indexes)}>
            {removeLabel}
          </kit.Item>
        )
      : undefined;

  const focusRow = (index: number) => table.current?.querySelectorAll<HTMLElement>('[role="row"][tabindex]')[index]?.focus();
  const onRowKey = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    const ctrl = event.ctrlKey || event.metaKey;
    if (event.key === "Enter") onPlay(index);
    else if (event.key === "Escape" && hasSelection) setSelection(noSelection);
    else if (ctrl && !event.altKey && event.key.toLowerCase() === "a") {
      event.preventDefault();
      setSelection(selectAll(tracks.length));
    } else if (event.key === "Delete" && onRemove) {
      event.preventDefault();
      onRemove(selection.rows.has(index) ? selected : [index]);
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !ctrl && !event.altKey) {
      // Up and down move through the songs; with Shift, the selection grows from where it started.
      const next = index + (event.key === "ArrowDown" ? 1 : -1);
      if (next < 0 || next >= tracks.length) return;
      event.preventDefault();
      focusRow(next);
      setSelection((s) => clickSelection(s.anchor === null ? { rows: new Set([index]), anchor: index } : s, next, { ctrl: false, shift: event.shiftKey }));
    }
  };

  // Every row can be dragged onto a playlist in Your Library; with onMove, also to another place in this list.
  const dragFrom = useRef<number[] | null>(null);
  const [over, setOver] = useState<Over>(null);
  const placeFor = (event: DragEvent<HTMLElement>): "before" | "after" => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY - rect.top < rect.height / 2 ? "before" : "after";
  };
  const columns = meta
    ? showAlbum
      ? "grid-cols-[2.5rem_minmax(0,4fr)_minmax(0,3fr)_minmax(7rem,2fr)_6rem]"
      : "grid-cols-[2.5rem_minmax(0,1fr)_minmax(7rem,12rem)_6rem]"
    : showAlbum
      ? "grid-cols-[2.5rem_minmax(0,4fr)_minmax(0,3fr)_6rem]"
      : "grid-cols-[2.5rem_minmax(0,1fr)_6rem]";

  return (
    <div ref={table} role="table" aria-label={label} className="text-sm">
      <div role="row" className={cn("grid items-center gap-4 border-b border-line px-4 pb-2 text-xs font-medium uppercase tracking-wider text-muted", columns)}>
        <span role="columnheader" className="text-right">
          #
        </span>
        <span role="columnheader">Title</span>
        {showAlbum && <span role="columnheader">Album</span>}
        {meta && <span role="columnheader">{meta.label}</span>}
        <span role="columnheader" className="flex justify-end pr-10">
          <Clock3 className="size-4" aria-label="Duration" />
        </span>
      </div>
      <div className="mt-2">
        {tracks.map((track, index) => {
          const before = pending.filter((song) => song.before === index);
          const current = track.id === currentId;
          const number = numbering === "track" ? (track.track_number ?? index + 1) : index + 1;
          const dropHere = over?.index === index ? over.place : null;
          const isSelected = selection.rows.has(index);
          const rows = rowsFor(index);
          return (
            <Fragment key={`${track.id}-${index}`}>
              {before.map((song) => (
                <PendingRow key={song.key} song={song} columns={columns} showAlbum={showAlbum} showArtwork={showArtwork} onRemove={onRemovePending} />
              ))}
              <TrackContextMenu track={track} selection={rows.length > 1 ? selectedTracks : undefined} extra={removeItem(rows)}>
                <div
                  role="row"
                  tabIndex={0}
                  aria-current={current ? "true" : undefined}
                  aria-selected={isSelected}
                  onClick={(e) => {
                    // Buttons and links in the row do their own thing.
                    if ((e.target as Element).closest("a, button")) return;
                    setSelection((s) => clickSelection(s, index, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }));
                  }}
                  onMouseDown={(e) => {
                    if (e.shiftKey) e.preventDefault(); // no text selection on Shift+click
                  }}
                  onContextMenu={() => {
                    if (!isSelected) selectOnly(index);
                  }}
                  onDoubleClick={() => (current ? togglePlay() : onPlay(index))}
                  onKeyDown={(e) => onRowKey(e, index)}
                  draggable
                  onDragStart={(e) => {
                    // Dragging one of several selected songs takes all of them, in the list's order.
                    if (!isSelected) selectOnly(index);
                    dragFrom.current = rows;
                    startTrackDrag(e, rows.map((i) => tracks[i]!));
                  }}
                  onDragEnd={() => {
                    dragFrom.current = null;
                    setOver(null);
                  }}
                  onDragOver={(e) => {
                    if (!onMove || dragFrom.current === null || !isTrackDrag(e) || dragFrom.current.includes(index)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const place = placeFor(e);
                    if (over?.index !== index || over.place !== place) setOver({ index, place });
                  }}
                  onDragLeave={(e) => {
                    if (over?.index === index && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                  }}
                  onDrop={(e) => {
                    const from = dragFrom.current;
                    dragFrom.current = null;
                    setOver(null);
                    if (!onMove || from === null || from.includes(index)) return;
                    e.preventDefault();
                    const place = placeFor(e);
                    // Dropping a row next to itself leaves it where it is.
                    if (from.length === 1 && ((place === "after" && from[0] === index + 1) || (place === "before" && from[0] === index - 1))) return;
                    onMove(from, index, place);
                  }}
                  title={!allowExplicit && track.explicit ? "Explicit content is off in Settings" : undefined}
                  className={cn(
                    "group relative grid h-14 select-none items-center gap-4 rounded-md px-4 [content-visibility:auto] hover:bg-hover focus-visible:bg-hover",
                    isSelected && "bg-active hover:bg-active focus-visible:bg-active",
                    !allowExplicit && track.explicit && "opacity-45",
                    columns,
                  )}
                >
                  {dropHere && <span aria-hidden className={cn("pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-brand", dropHere === "before" ? "top-0" : "bottom-0")} />}
                  <div role="cell" className="relative flex justify-end text-muted tabular-nums">
                    <span className={cn("group-hover:invisible", current && "text-brand")}>{current && playing ? <EqualizerBars /> : <NumberOrRing trackId={track.id} number={number} />}</span>
                    <button
                      type="button"
                      aria-label={current && playing ? `Pause ${track.title}` : `Play ${track.title}`}
                      onClick={() => (current ? togglePlay() : onPlay(index))}
                      className="invisible absolute inset-y-0 right-0 grid place-items-center text-fg group-hover:visible focus-visible:visible"
                    >
                      {current && playing ? <Pause className="size-4" fill="currentColor" aria-hidden /> : <Play className="size-4" fill="currentColor" aria-hidden />}
                    </button>
                  </div>
                  <div role="cell" className="flex min-w-0 items-center gap-3">
                    {showArtwork && <Artwork src={track.artwork_url} size={64} className="size-10" />}
                    <div className="grid min-w-0">
                      <span className={cn("truncate text-[15px]", current ? "text-brand" : "text-fg")}>{track.title}</span>
                      <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
                        <DownloadedIcon trackId={track.id} />
                        {track.explicit && (
                          <span aria-label="Explicit" title="Explicit" className="shrink-0 rounded-[3px] bg-muted/80 px-1 text-[10px] font-bold leading-4 text-panel">
                            E
                          </span>
                        )}
                        {track.has_video && musicVideos && <SquarePlay className="size-3.5 shrink-0" aria-label="Has a music video" role="img" />}
                        <ArtistLinks artists={track.artists} />
                      </span>
                    </div>
                  </div>
                  {showAlbum && (
                    <div role="cell" className="min-w-0 truncate text-[13px] text-muted">
                      {track.album && (
                        <Link to={`/album/${track.album.id}`} className="hover:text-fg hover:underline">
                          {track.album.title}
                        </Link>
                      )}
                    </div>
                  )}
                  {meta && (
                    <div role="cell" className="min-w-0 truncate text-[13px] text-muted">
                      {meta.cell(index)}
                    </div>
                  )}
                  <div role="cell" className="flex items-center justify-end gap-1 text-[13px] text-muted tabular-nums">
                    <LikeButton track={track} />
                    <span className="w-10 text-right">{formatDuration(track.duration_ms / 1000)}</span>
                    <TrackDropdown
                      track={track}
                      selection={rows.length > 1 ? selectedTracks : undefined}
                      extra={removeItem(rows)}
                      trigger={
                        <button
                          type="button"
                          aria-label={`More for ${track.title}`}
                          className="grid size-8 place-items-center rounded-full text-muted opacity-0 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                        >
                          <MoreHorizontal className="size-4" aria-hidden />
                        </button>
                      }
                    />
                  </div>
                </div>
              </TrackContextMenu>
            </Fragment>
          );
        })}
        {pending
          .filter((song) => song.before >= tracks.length)
          .map((song) => (
            <PendingRow key={song.key} song={song} columns={columns} showAlbum={showAlbum} showArtwork={showArtwork} onRemove={onRemovePending} />
          ))}
      </div>
    </div>
  );
}

const PENDING_ICONS = { working: Loader2, waiting: Clock, failed: AlertTriangle, missing: CircleSlash } as const;

/** A song that can’t play yet, greyed out: what it is and where it stands ("Downloading 42%", "Not in your library"). */
function PendingRow({
  song,
  columns,
  showAlbum,
  showArtwork,
  onRemove,
}: {
  song: PendingSong;
  columns: string;
  showAlbum: boolean;
  showArtwork: boolean;
  onRemove?: (song: PendingSong) => void;
}) {
  const Icon = PENDING_ICONS[song.status.tone];
  const status = (
    <span className={cn("truncate text-[13px]", song.status.tone === "failed" && "text-danger")} data-testid="pending-status">
      {song.status.label}
    </span>
  );
  return (
    <div role="row" aria-label={`${song.title}, ${song.status.label}`} className={cn("group relative grid h-14 select-none items-center gap-4 rounded-md px-4 text-muted", columns)}>
      <div role="cell" className="flex justify-end">
        <Icon className={cn("size-4", song.status.tone === "working" && "animate-spin")} aria-hidden />
      </div>
      <div role="cell" className="flex min-w-0 items-center gap-3 opacity-60">
        {showArtwork && (
          <div className="grid size-10 shrink-0 place-items-center rounded-md bg-raised">
            <Music2 className="size-4" aria-hidden />
          </div>
        )}
        <div className="grid min-w-0">
          <span className="truncate text-[15px] text-fg/80">{song.title}</span>
          <span className="truncate text-[13px]">{song.artist}</span>
        </div>
      </div>
      {showAlbum && (
        <div role="cell" className="min-w-0">
          {status}
        </div>
      )}
      <div role="cell" className="flex items-center justify-end gap-1">
        {!showAlbum && status}
        {onRemove && song.entryId && (
          <button
            type="button"
            aria-label={`Remove ${song.title} from this playlist`}
            onClick={() => onRemove(song)}
            className="grid size-8 place-items-center rounded-full text-muted opacity-0 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

/** A song’s number, or while it downloads (or waits to) a ring of how far along it is. */
function NumberOrRing({ trackId, number }: { trackId: string; number: number }) {
  const download = useDownloads((s) => s.tracks[trackId.toLowerCase()]);
  return download ? <DownloadRing download={download} /> : <>{number}</>;
}

/** A ring that fills as a song downloads: empty while it waits its turn, spinning when the size isn’t known. */
export function DownloadRing({ download, className }: { download: TrackDownload; className?: string }) {
  const label = download.waiting ? "Waiting to download" : download.fraction === null ? "Downloading" : `Downloading, ${Math.round(download.fraction * 100)}%`;
  const radius = 6;
  const length = 2 * Math.PI * radius;
  const filled = download.waiting ? 0 : (download.fraction ?? 0.25);
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-grid size-4 place-items-center align-middle", className)}>
      <svg viewBox="0 0 16 16" className={cn("size-4", !download.waiting && download.fraction === null && "animate-spin")} aria-hidden>
        <circle cx="8" cy="8" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
        {filled > 0 && (
          <circle
            cx="8"
            cy="8"
            r={radius}
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - filled)}
            transform="rotate(-90 8 8)"
          />
        )}
      </svg>
    </span>
  );
}

/** The mark of a song downloaded to this computer. */
function DownloadedIcon({ trackId }: { trackId: string }) {
  const downloaded = useDownloads((s) => s.downloadedIds.has(trackId.toLowerCase()));
  if (!downloaded) return null;
  return <CircleArrowDown className="size-3.5 shrink-0 text-brand" fill="currentColor" stroke="var(--color-panel)" strokeWidth={2.5} aria-label="Downloaded" role="img" />;
}

/** The little bars that show which row is playing. */
export function EqualizerBars() {
  return (
    <span aria-label="Playing" className="inline-flex h-3.5 items-end gap-[2px]">
      {[0, 1, 2].map((i) => (
        <span key={i} className="w-[3px] animate-[eq_0.9s_ease-in-out_infinite] rounded-sm bg-brand" style={{ animationDelay: `${i * 0.15}s`, height: "100%" }} />
      ))}
    </span>
  );
}

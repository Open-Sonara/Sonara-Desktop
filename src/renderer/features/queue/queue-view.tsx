import { X } from "lucide-react";
import { ContextMenu } from "radix-ui";
import { useEffect, useMemo, useRef, useState, type DragEvent, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useRemoteDevice } from "@/components/connect/use-remote";
import { Artwork } from "@/components/artwork";
import { EqualizerBars } from "@/components/track-list";
import { AddToPlaylistSub, menuContent, menuItem, menuSeparator, toggleLikedAll, useAllLiked } from "@/components/track-menu";
import { clickSelection, noSelection, remapSelection, selectAll, selectedRows, type Selection } from "@/components/track-selection";
import { Button, IconButton } from "@/components/ui";
import { isTrackDrag, startTrackDrag } from "@/features/library/track-drag";
import { artistNames, type QueueEntry } from "@/lib/player/types";
import { cn } from "@/lib/utils";
import { navigate } from "@/router";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";
import type { DropPlace } from "./drop-index";
import { changeQueue } from "@/features/undo/queue-changes";
import { moveQueueEntries, removeQueueEntries } from "./move-entries";

type Place = DropPlace;

interface RowProps {
  entry: QueueEntry;
  index: number;
  current: boolean;
  selected?: boolean;
  over?: Place | null;
  /** Up next only: selecting, dragging and keys. */
  handlers?: {
    draggable: boolean;
    onClick: (event: MouseEvent) => void;
    onContextMenu: () => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onDragStart: (event: DragEvent) => void;
    onDragEnd: () => void;
    onDragOver: (event: DragEvent<HTMLElement>) => void;
    onDrop: (event: DragEvent<HTMLElement>) => void;
  };
}

/** A queue row; other props (from the right-click menu around it) go to its element. */
function Row({ entry, index, current, selected = false, over = null, handlers, ...menuProps }: RowProps & Omit<HTMLAttributes<HTMLLIElement>, keyof RowProps>) {
  const jumpTo = usePlayerStore((s) => s.jumpTo);
  const remove = usePlayerStore((s) => s.removeFromQueue);
  const playing = usePlayerStore((s) => s.isPlaying);
  return (
    <li
      {...menuProps}
      className={cn("group relative flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover", selected && "bg-active hover:bg-active")}
      aria-selected={handlers ? selected : undefined}
      draggable={handlers?.draggable}
      onContextMenu={(event) => {
        handlers?.onContextMenu();
        menuProps.onContextMenu?.(event);
      }}
      onDragStart={handlers?.onDragStart}
      onDragEnd={handlers?.onDragEnd}
      onDragOver={handlers?.onDragOver}
      onDrop={handlers?.onDrop}
    >
      {over && <span aria-hidden className={cn("pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-brand", over === "before" ? "top-0" : "bottom-0")} />}
      <button
        type="button"
        className="flex min-w-0 flex-1 select-none items-center gap-3 text-left"
        onClick={handlers?.onClick}
        onMouseDown={(e) => {
          if (e.shiftKey) e.preventDefault(); // no text selection on Shift+click
        }}
        onDoubleClick={() => jumpTo(index)}
        onKeyDown={(e) => {
          if (e.key === "Enter") jumpTo(index);
          else handlers?.onKeyDown(e);
        }}
      >
        <Artwork src={entry.track.artwork_url} size={64} className="size-10" />
        <span className="grid min-w-0">
          <span className={cn("flex items-center gap-2 truncate text-[14px]", current ? "text-brand" : "text-fg")}>
            {current && playing && <EqualizerBars />}
            <span className="truncate">{entry.track.title}</span>
          </span>
          <span className="truncate text-[12px] text-muted">{artistNames(entry.track)}</span>
        </span>
      </button>
      {!current && (
        <IconButton label={`Remove ${entry.track.title} from the queue`} tooltip="Remove" size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => changeQueue(`Removed “${entry.track.title}” from the queue`, () => remove(entry.uid), { notify: true })}>
          <X className="size-4" aria-hidden />
        </IconButton>
      )}
    </li>
  );
}

/** “Night Drive” or “3 songs”, for messages about queue entries. */
function count(entries: QueueEntry[]): string {
  return entries.length === 1 ? `“${entries[0]!.track.title}”` : `${entries.length} songs`;
}

/** Removes songs coming up; the toast’s Undo (or Ctrl+Z) puts them back. */
function removeFromQueue(entries: QueueEntry[]): void {
  changeQueue(`Removed ${count(entries)} from the queue`, () => removeQueueEntries(usePlayerStore.getState, entries.map((e) => e.uid)), { notify: true });
}

/** Right-click on songs coming up: play them next, remove them, add them to a playlist or Liked Songs, go to them. */
function QueueMenu({ entries, children }: { entries: QueueEntry[]; children: ReactNode }) {
  const tracks = entries.map((e) => e.track);
  const allLiked = useAllLiked(tracks);
  const uids = entries.map((e) => e.uid);
  const one = entries.length === 1 ? entries[0]!.track : null;
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} collisionPadding={8}>
          {!one && <ContextMenu.Label className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-muted">{entries.length} songs selected</ContextMenu.Label>}
          <ContextMenu.Item className={menuItem} onSelect={() => changeQueue(`${count(entries)} ${entries.length === 1 ? "plays" : "play"} next`, () => moveQueueEntries(usePlayerStore.getState, uids, null))}>
            Play next
          </ContextMenu.Item>
          <ContextMenu.Item className={menuItem} onSelect={() => removeFromQueue(entries)}>
            Remove from queue
          </ContextMenu.Item>
          <ContextMenu.Separator className={menuSeparator} />
          <AddToPlaylistSub kit={ContextMenu} trackIds={tracks.map((t) => t.id)} />
          <ContextMenu.Item className={menuItem} onSelect={() => toggleLikedAll(tracks, allLiked)}>
            {allLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}
          </ContextMenu.Item>
          {one && (one.album || one.artists.length > 0) && <ContextMenu.Separator className={menuSeparator} />}
          {one?.album && (
            <ContextMenu.Item className={menuItem} onSelect={() => navigate(`/album/${one.album!.id}`)}>
              Go to album
            </ContextMenu.Item>
          )}
          {one?.artists.map((a) => (
            <ContextMenu.Item key={a.id} className={menuItem} onSelect={() => navigate(`/artist/${a.id}`)}>
              <span className="truncate">Go to {one.artists.length > 1 ? a.name : "artist"}</span>
            </ContextMenu.Item>
          ))}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/**
 * What plays now and next. Double-click a song to play it. Songs coming up can be selected (click, Ctrl+click,
 * Shift+click, Ctrl+A), dragged into another order together, played next or removed (right-click, or Delete).
 */
export function QueueView() {
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.index);
  const current = usePlayerStore(selectCurrentEntry);
  const clear = usePlayerStore((s) => s.clearUpcoming);
  const remote = useRemoteDevice();
  const list = useRef<HTMLUListElement>(null);
  const upNext = useMemo(() => (index >= 0 ? queue.slice(index + 1) : queue), [queue, index]);

  // The selection is of songs coming up. When the queue changes (a move, a song ending), the same entries stay
  // selected where they are now, so they can be moved again; a click elsewhere or Esc clears it.
  const listKey = upNext.map((e) => e.uid).join(",");
  const [selection, setSelection] = useState<Selection>(noSelection);
  const [selectionFor, setSelectionFor] = useState(listKey);
  if (selectionFor !== listKey) {
    setSelectionFor(listKey);
    setSelection(remapSelection(selection, selectionFor.split(","), listKey.split(",")));
  }
  const selected = selectedRows(selection);
  const hasSelection = selected.length > 0;
  useEffect(() => {
    if (!hasSelection) return;
    const onDown = (event: globalThis.MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || list.current?.contains(target) || target.closest('[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]')) return;
      setSelection(noSelection);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [hasSelection]);

  const dragFrom = useRef<string[] | null>(null);
  const [over, setOver] = useState<{ index: number; place: Place } | null>(null);
  if (queue.length === 0) return <p className="px-4 py-10 text-center text-sm text-muted">The queue is empty. Play something, or add songs with Add to queue.</p>;

  // Songs an action on row `i` is for: every selected song when it's one of them, otherwise just that one.
  const rowsFor = (i: number) => (selected.length > 1 && selection.rows.has(i) ? selected : [i]);
  const uidsOf = (rows: number[]) => rows.map((i) => upNext[i]!.uid);
  const placeFor = (event: DragEvent<HTMLElement>): Place => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY - rect.top < rect.height / 2 ? "before" : "after";
  };
  const focusRow = (i: number) => list.current?.querySelectorAll<HTMLElement>("li > button")[i]?.focus();

  const handlersFor = (entry: QueueEntry, i: number): RowProps["handlers"] => ({
    // While another device plays, this is only the queue as last seen here: it can't be changed.
    draggable: !remote,
    onClick: (event) => setSelection((s) => clickSelection(s, i, { ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey })),
    onContextMenu: () => {
      if (!selection.rows.has(i)) setSelection({ rows: new Set([i]), anchor: i });
    },
    onKeyDown: (event) => {
      const ctrl = event.ctrlKey || event.metaKey;
      if (event.key === "Escape" && hasSelection) setSelection(noSelection);
      else if (ctrl && !event.altKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setSelection(selectAll(upNext.length));
      } else if (event.key === "Delete" && !remote) {
        event.preventDefault();
        removeFromQueue((selection.rows.has(i) ? selected : [i]).map((r) => upNext[r]!));
      } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !ctrl && !event.altKey) {
        const next = i + (event.key === "ArrowDown" ? 1 : -1);
        if (next < 0 || next >= upNext.length) return;
        event.preventDefault();
        focusRow(next);
        setSelection((s) => clickSelection(s.anchor === null ? { rows: new Set([i]), anchor: i } : s, next, { ctrl: false, shift: event.shiftKey }));
      }
    },
    onDragStart: (event) => {
      const rows = rowsFor(i);
      if (!selection.rows.has(i)) setSelection({ rows: new Set([i]), anchor: i });
      dragFrom.current = uidsOf(rows);
      startTrackDrag(
        event,
        rows.map((r) => upNext[r]!.track),
      );
    },
    onDragEnd: () => {
      dragFrom.current = null;
      setOver(null);
    },
    onDragOver: (event) => {
      if (remote || dragFrom.current === null || !isTrackDrag(event) || dragFrom.current.includes(entry.uid)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const place = placeFor(event);
      if (over?.index !== i || over.place !== place) setOver({ index: i, place });
    },
    onDrop: (event) => {
      const uids = dragFrom.current;
      dragFrom.current = null;
      setOver(null);
      if (remote || uids === null || uids.includes(entry.uid)) return;
      event.preventDefault();
      const place = placeFor(event);
      changeQueue(`Moved ${uids.length === 1 ? "1 song" : `${uids.length} songs`} in the queue`, () => moveQueueEntries(usePlayerStore.getState, uids, { uid: entry.uid, place }));
    },
  });

  return (
    <div className="px-2 pb-6">
      {remote && <p className="px-2 pb-3 text-xs text-muted">Playing on {remote.name}. This is the queue as this computer last saw it.</p>}
      {current && (
        <section aria-labelledby="queue-now">
          <h3 id="queue-now" className="px-2 pb-1 pt-2 text-sm font-bold">
            Now playing
          </h3>
          <ul>
            <Row entry={current} index={index} current />
          </ul>
        </section>
      )}
      <section aria-labelledby="queue-next" className="mt-4">
        <div className="flex items-center justify-between px-2 pb-1">
          <h3 id="queue-next" className="text-sm font-bold">
            Next up
          </h3>
          {upNext.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => changeQueue("Cleared the queue", clear, { notify: true })}>
              Clear queue
            </Button>
          )}
        </div>
        {upNext.length === 0 ? (
          <p className="px-2 py-3 text-[13px] text-muted">Nothing after this song.</p>
        ) : (
          <ul ref={list} aria-label="Next up">
            {upNext.map((entry, i) => {
              const row = (
                <Row
                  key={entry.uid}
                  entry={entry}
                  index={index + 1 + i}
                  current={false}
                  selected={selection.rows.has(i)}
                  over={over?.index === i ? over.place : null}
                  handlers={handlersFor(entry, i)}
                />
              );
              return remote ? (
                row
              ) : (
                <QueueMenu key={entry.uid} entries={rowsFor(i).map((r) => upNext[r]!)}>
                  {row}
                </QueueMenu>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

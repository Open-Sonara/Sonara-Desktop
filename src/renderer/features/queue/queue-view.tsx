import { X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { useRemoteDevice } from "@/components/connect/use-remote";
import { Artwork } from "@/components/artwork";
import { EqualizerBars } from "@/components/track-list";
import { Button, IconButton } from "@/components/ui";
import { isTrackDrag, startTrackDrag } from "@/features/library/track-drag";
import { artistNames, type QueueEntry } from "@/lib/player/types";
import { cn } from "@/lib/utils";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";
import { dropIndex, type DropPlace } from "./drop-index";

type Place = DropPlace;

interface RowDrag {
  draggable: boolean;
  over: Place | null;
  onDragStart: (event: DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
}

function Row({ entry, index, current, drag }: { entry: QueueEntry; index: number; current: boolean; drag?: RowDrag }) {
  const jumpTo = usePlayerStore((s) => s.jumpTo);
  const remove = usePlayerStore((s) => s.removeFromQueue);
  const playing = usePlayerStore((s) => s.isPlaying);
  return (
    <li
      className="group relative flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover"
      draggable={drag?.draggable}
      onDragStart={drag?.onDragStart}
      onDragEnd={drag?.onDragEnd}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
    >
      {drag?.over && <span aria-hidden className={cn("pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-brand", drag.over === "before" ? "top-0" : "bottom-0")} />}
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onDoubleClick={() => jumpTo(index)} onKeyDown={(e) => e.key === "Enter" && jumpTo(index)}>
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
        <IconButton label={`Remove ${entry.track.title} from the queue`} tooltip="Remove" size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(entry.uid)}>
          <X className="size-4" aria-hidden />
        </IconButton>
      )}
    </li>
  );
}

/** What plays now and next. Double-click a song to play it; drag the songs coming up into another order. */
export function QueueView() {
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.index);
  const current = usePlayerStore(selectCurrentEntry);
  const clear = usePlayerStore((s) => s.clearQueue);
  const move = usePlayerStore((s) => s.moveInQueue);
  const remote = useRemoteDevice();
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<{ index: number; place: Place } | null>(null);
  const upNext = index >= 0 ? queue.slice(index + 1) : queue;
  if (queue.length === 0) return <p className="px-4 py-10 text-center text-sm text-muted">The queue is empty. Play something, or add songs with Add to queue.</p>;

  const placeFor = (event: DragEvent<HTMLElement>): Place => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY - rect.top < rect.height / 2 ? "before" : "after";
  };
  const dragFor = (entry: QueueEntry, at: number): RowDrag => ({
    draggable: true,
    over: over?.index === at ? over.place : null,
    onDragStart: (event) => {
      dragFrom.current = at;
      startTrackDrag(event, [entry.track]);
    },
    onDragEnd: () => {
      dragFrom.current = null;
      setOver(null);
    },
    onDragOver: (event) => {
      // While another device plays, this is only the queue as last seen here: it can't be reordered.
      if (remote || dragFrom.current === null || !isTrackDrag(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const place = placeFor(event);
      if (over?.index !== at || over.place !== place) setOver({ index: at, place });
    },
    onDrop: (event) => {
      const from = dragFrom.current;
      dragFrom.current = null;
      setOver(null);
      if (remote || from === null) return;
      event.preventDefault();
      const to = dropIndex(from, at, placeFor(event));
      if (to !== from) move(from, to);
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
            <Button size="sm" variant="ghost" onClick={clear}>
              Clear queue
            </Button>
          )}
        </div>
        {upNext.length === 0 ? (
          <p className="px-2 py-3 text-[13px] text-muted">Nothing after this song.</p>
        ) : (
          <ul aria-label="Next up">
            {upNext.map((entry, i) => (
              <Row key={entry.uid} entry={entry} index={index + 1 + i} current={false} drag={dragFor(entry, index + 1 + i)} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

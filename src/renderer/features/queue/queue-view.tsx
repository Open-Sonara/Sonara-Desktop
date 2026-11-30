import { X } from "lucide-react";
import { useRemoteDevice } from "@/components/connect/use-remote";
import { Artwork } from "@/components/artwork";
import { EqualizerBars } from "@/components/track-list";
import { Button, IconButton } from "@/components/ui";
import { artistNames, type QueueEntry } from "@/lib/player/types";
import { cn } from "@/lib/utils";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";

function Row({ entry, index, current }: { entry: QueueEntry; index: number; current: boolean }) {
  const jumpTo = usePlayerStore((s) => s.jumpTo);
  const remove = usePlayerStore((s) => s.removeFromQueue);
  const playing = usePlayerStore((s) => s.isPlaying);
  return (
    <li className="group flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-hover">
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

/** What plays now and next. Double-click a song to play it. */
export function QueueView() {
  const queue = usePlayerStore((s) => s.queue);
  const index = usePlayerStore((s) => s.index);
  const current = usePlayerStore(selectCurrentEntry);
  const clear = usePlayerStore((s) => s.clearQueue);
  const remote = useRemoteDevice();
  const upNext = index >= 0 ? queue.slice(index + 1) : queue;
  if (queue.length === 0) return <p className="px-4 py-10 text-center text-sm text-muted">The queue is empty. Play something, or add songs with Add to queue.</p>;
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
          <ul>
            {upNext.map((entry, i) => (
              <Row key={entry.uid} entry={entry} index={index + 1 + i} current={false} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

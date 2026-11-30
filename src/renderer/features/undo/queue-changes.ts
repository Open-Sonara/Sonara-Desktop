import type { QueueEntry } from "@/lib/player/types";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";
import { recordChange } from "./undo";

interface QueueSnapshot {
  queue: QueueEntry[];
  baseOrder: string[];
  index: number;
}

function snapshot(): QueueSnapshot {
  const { queue, baseOrder, index } = usePlayerStore.getState();
  return { queue, baseOrder, index };
}

/**
 * Puts the queue back as it was, keeping the song that plays now: its place in the restored queue becomes the current
 * one (when it isn't in it, the song that was current then).
 */
function restore(to: QueueSnapshot): void {
  const current = selectCurrentEntry(usePlayerStore.getState())?.uid ?? null;
  const found = current ? to.queue.findIndex((e) => e.uid === current) : -1;
  const index = found >= 0 ? found : Math.min(to.index, to.queue.length - 1);
  usePlayerStore.setState({ queue: to.queue, baseOrder: to.baseOrder, index });
}

/**
 * Changes this computer's queue so it can be undone: `label` says what was done ("Removed 2 songs from the queue");
 * with `notify`, a toast says it with an Undo button.
 */
export function changeQueue(label: string, change: () => void, { notify = false } = {}): void {
  const before = snapshot();
  change();
  const after = snapshot();
  if (before.queue === after.queue) return;
  recordChange(
    label,
    async () => restore(before),
    async () => restore(after),
    { notify },
  );
}

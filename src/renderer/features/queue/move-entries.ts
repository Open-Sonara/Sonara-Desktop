import type { PlayerState } from "@/stores/player-store";
import { dropIndex, type DropPlace } from "./drop-index";

type Queue = Pick<PlayerState, "queue" | "index" | "moveInQueue">;

/**
 * Moves queue entries (by uid, in the order given) before or after another entry, or with `target` null right after
 * the song playing now ("Play next"; the top of the queue when nothing plays). They stay together, in that order.
 */
export function moveQueueEntries(get: () => Queue, uids: string[], target: { uid: string; place: DropPlace } | null): void {
  let anchor = target;
  for (const uid of uids) {
    const { queue, index } = get();
    const from = queue.findIndex((e) => e.uid === uid);
    if (from < 0) continue;
    let to: number;
    if (anchor) {
      const at = queue.findIndex((e) => e.uid === anchor!.uid);
      if (at < 0) continue;
      to = dropIndex(from, at, anchor.place);
    } else {
      to = index < 0 ? 0 : from > index ? index + 1 : index;
    }
    if (to !== from) get().moveInQueue(from, to);
    anchor = { uid, place: "after" };
  }
}

/** Removes queue entries by uid. */
export function removeQueueEntries(get: () => Pick<PlayerState, "removeFromQueue">, uids: string[]): void {
  for (const uid of uids) get().removeFromQueue(uid);
}

import { describe, expect, it } from "vitest";
import { moveQueueEntries } from "../../src/renderer/features/queue/move-entries";
import { indexAfterMove, moveItem } from "../../src/renderer/lib/player/queue";
import type { PlayerState } from "../../src/renderer/stores/player-store";

/** A queue of entries named by letter, with the store's own move rules; `index` is the song playing. */
function queue(letters: string, index: number) {
  const state = {
    queue: [...letters].map((uid) => ({ uid })) as unknown as PlayerState["queue"],
    index,
    moveInQueue(from: number, to: number) {
      state.queue = moveItem(state.queue, from, to);
      state.index = indexAfterMove(state.index, from, to);
    },
  };
  return { get: () => state, order: () => state.queue.map((e) => e.uid).join(""), playing: () => state.queue[state.index]?.uid };
}

describe("moveQueueEntries", () => {
  it("moves several songs together, in order, before or after another", () => {
    const q = queue("abcdefg", 0);
    moveQueueEntries(q.get, ["e", "c"], { uid: "b", place: "before" });
    expect(q.order()).toBe("aecbdfg");
    const r = queue("abcdefg", 0);
    moveQueueEntries(r.get, ["b", "c"], { uid: "f", place: "after" });
    expect(r.order()).toBe("adefbcg");
    expect(r.playing()).toBe("a");
  });

  it("plays songs next: right after the one playing now, keeping their order", () => {
    const q = queue("abcdefg", 1);
    moveQueueEntries(q.get, ["f", "d"], null);
    expect(q.order()).toBe("abfdceg");
    expect(q.playing()).toBe("b");
  });

  it("plays songs next at the top of the queue when nothing plays", () => {
    const q = queue("abcd", -1);
    moveQueueEntries(q.get, ["c", "d"], null);
    expect(q.order()).toBe("cdab");
  });
});

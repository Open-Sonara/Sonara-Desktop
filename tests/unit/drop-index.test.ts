import { describe, expect, it } from "vitest";
import { moveItem } from "../../src/renderer/lib/player/queue";
import { dropIndex } from "../../src/renderer/features/queue/drop-index";

const order = (from: number, target: number, place: "before" | "after") => moveItem(["a", "b", "c", "d"], from, dropIndex(from, target, place)).join("");

describe("dropIndex", () => {
  it("puts a song dragged down before or after the song it's dropped on", () => {
    expect(order(0, 2, "before")).toBe("bacd");
    expect(order(0, 2, "after")).toBe("bcad");
    expect(order(0, 3, "after")).toBe("bcda");
  });

  it("puts a song dragged up before or after the song it's dropped on", () => {
    expect(order(3, 1, "before")).toBe("adbc");
    expect(order(3, 1, "after")).toBe("abdc");
    expect(order(3, 0, "before")).toBe("dabc");
  });

  it("leaves a song dropped next to itself where it is", () => {
    expect(order(1, 2, "before")).toBe("abcd");
    expect(order(2, 1, "after")).toBe("abcd");
  });
});

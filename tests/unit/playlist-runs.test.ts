import { describe, expect, it } from "vitest";
import { runsAfter, runsBefore } from "../../src/renderer/features/undo/playlist-changes";

const order = ["a", "b", "c", "d", "e", "f"];

describe("runs of picked playlist entries", () => {
  it("groups consecutive entries with the kept entry before them", () => {
    expect(runsAfter(order, new Set(["a", "c", "d", "f"]))).toEqual([
      { ids: ["a"], after: null },
      { ids: ["c", "d"], after: "b" },
      { ids: ["f"], after: "e" },
    ]);
  });

  it("groups consecutive entries with the kept entry after them", () => {
    expect(runsBefore(order, new Set(["a", "c", "d", "f"]))).toEqual([
      { ids: ["a"], before: "b" },
      { ids: ["c", "d"], before: "e" },
      { ids: ["f"], before: null },
    ]);
  });

  it("has nothing to put back when nothing was picked", () => {
    expect(runsAfter(order, new Set())).toEqual([]);
    expect(runsBefore(order, new Set(order))).toEqual([{ ids: order, before: null }]);
  });
});

import { describe, expect, it } from "vitest";
import { clickSelection, noSelection, remapSelection, selectAll, selectedRows } from "../../src/renderer/components/track-selection";

const click = { ctrl: false, shift: false };
const ctrl = { ctrl: true, shift: false };
const shift = { ctrl: false, shift: true };

describe("song list selection", () => {
  it("selects one row with a click, and moves the selection with the next", () => {
    const one = clickSelection(noSelection, 2, click);
    expect(selectedRows(one)).toEqual([2]);
    expect(selectedRows(clickSelection(one, 5, click))).toEqual([5]);
  });

  it("adds and removes rows with Ctrl", () => {
    let selection = clickSelection(noSelection, 1, click);
    selection = clickSelection(selection, 4, ctrl);
    selection = clickSelection(selection, 2, ctrl);
    expect(selectedRows(selection)).toEqual([1, 2, 4]);
    expect(selectedRows(clickSelection(selection, 4, ctrl))).toEqual([1, 2]);
  });

  it("selects a range with Shift, in either direction, from the last clicked row", () => {
    const start = clickSelection(noSelection, 3, click);
    expect(selectedRows(clickSelection(start, 6, shift))).toEqual([3, 4, 5, 6]);
    expect(selectedRows(clickSelection(start, 1, shift))).toEqual([1, 2, 3]);
    // Another Shift+click changes the range from the same row.
    expect(selectedRows(clickSelection(clickSelection(start, 6, shift), 4, shift))).toEqual([3, 4]);
  });

  it("adds a range to the selection with Ctrl+Shift", () => {
    let selection = clickSelection(noSelection, 0, click);
    selection = clickSelection(selection, 5, ctrl);
    selection = clickSelection(selection, 7, { ctrl: true, shift: true });
    expect(selectedRows(selection)).toEqual([0, 5, 6, 7]);
  });

  it("treats Shift without an earlier click as a click", () => {
    expect(selectedRows(clickSelection(noSelection, 2, shift))).toEqual([2]);
  });

  it("selects every row", () => {
    expect(selectedRows(selectAll(3))).toEqual([0, 1, 2]);
    expect(selectAll(0).anchor).toBeNull();
  });

  it("keeps the same songs selected when the list changes, so a moved selection can be moved again", () => {
    const before = ["a", "b", "c", "d"];
    const selection = clickSelection(clickSelection(noSelection, 1, click), 2, ctrl); // b, c
    // b and c moved to the top.
    const moved = remapSelection(selection, before, ["b", "c", "a", "d"]);
    expect(selectedRows(moved)).toEqual([0, 1]);
    expect(moved.anchor).toBe(1); // c, the last one clicked
    // c left the list: only b stays; nothing left means nothing selected.
    expect(selectedRows(remapSelection(moved, ["b", "c", "a", "d"], ["a", "b", "d"]))).toEqual([1]);
    expect(remapSelection(moved, ["b", "c", "a", "d"], ["a", "d"])).toEqual(noSelection);
    expect(remapSelection(noSelection, before, ["d", "c", "b", "a"])).toEqual(noSelection);
  });
});

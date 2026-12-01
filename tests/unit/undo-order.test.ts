import { describe, expect, it } from "vitest";
import { recordChange, redoLast, undoLast } from "../../src/renderer/features/undo/undo";

describe("undo and redo in turn", () => {
  it("redoes a change whose undo was still waiting for the server when Ctrl+Y came", async () => {
    const calls: string[] = [];
    let finishUndo: () => void = () => undefined;
    recordChange(
      "Added 2 songs to Road trip",
      () =>
        new Promise<void>((resolve) => {
          calls.push("undo started");
          finishUndo = () => {
            calls.push("undo done");
            resolve();
          };
        }),
      async () => {
        calls.push("redo");
      },
    );
    const undo = undoLast();
    const redo = redoLast(); // pressed before the undo finished
    await Promise.resolve();
    finishUndo();
    await Promise.all([undo, redo]);
    expect(calls).toEqual(["undo started", "undo done", "redo"]);
  });
});

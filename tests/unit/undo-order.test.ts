import { describe, expect, it } from "vitest";
import { change, recordChange, redoLast, undoLast } from "../../src/renderer/features/undo/undo";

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

  it("undoes a change still waiting for the server once it's done, not the change before it", async () => {
    const calls: string[] = [];
    await change("Moved 1 song in Road trip", async () => undefined, async () => void calls.push("undo the move"), async () => undefined);
    let finishLike: () => void = () => undefined;
    const like = change(
      "Saved “Neon Rain” to Liked Songs",
      () => new Promise<void>((resolve) => (finishLike = resolve)),
      async () => void calls.push("undo the like"),
      async () => undefined,
    );
    const undo = undoLast(); // Ctrl+Z before the like is saved
    await Promise.resolve();
    finishLike();
    await Promise.all([like, undo]);
    expect(calls).toEqual(["undo the like"]);
  });

  it("records nothing for a change that turned out to change nothing, or failed", async () => {
    const calls: string[] = [];
    await change("Moved 1 song in Road trip", async () => undefined, async () => void calls.push("undo the move"), async () => undefined);
    expect(await change("Added 1 song to Road trip", async () => null, async () => void calls.push("undo the add"), async () => undefined)).toBe(false);
    await expect(change("Added 1 song to Road trip", async () => Promise.reject(new Error("offline")), async () => void calls.push("undo the add"), async () => undefined)).rejects.toThrow("offline");
    await undoLast();
    expect(calls).toEqual(["undo the move"]);
  });
});

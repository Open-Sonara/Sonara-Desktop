import { describe, expect, it } from "vitest";
import { createHistory } from "../../src/renderer/features/undo/history";

const noop = async () => undefined;

function setup() {
  let time = 0;
  const history = createHistory({ windowMs: 15 * 60_000, max: 3, now: () => time });
  return { history, tick: (ms: number) => (time += ms) };
}

describe("undo history", () => {
  it("undoes the latest change first, and redoes what was undone", () => {
    const { history } = setup();
    history.record("first", noop, noop);
    const second = history.record("second", noop, noop);
    expect(history.peekUndo()?.label).toBe("second");
    history.markUndone(second);
    expect(history.peekUndo()?.label).toBe("first");
    expect(history.peekRedo()?.label).toBe("second");
    history.markRedone(history.peekRedo()!);
    expect(history.peekUndo()?.label).toBe("second");
    expect(history.peekRedo()).toBeNull();
  });

  it("forgets what could be redone once something new is done", () => {
    const { history } = setup();
    history.markUndone(history.record("first", noop, noop));
    history.record("second", noop, noop);
    expect(history.peekRedo()).toBeNull();
  });

  it("can't undo changes older than its window", () => {
    const { history, tick } = setup();
    const old = history.record("old", noop, noop);
    tick(10 * 60_000);
    history.record("recent", noop, noop);
    tick(6 * 60_000);
    expect(history.find(old.id)).toBeNull();
    expect(history.peekUndo()?.label).toBe("recent");
    tick(10 * 60_000);
    expect(history.peekUndo()).toBeNull();
  });

  it("keeps a limited number of changes", () => {
    const { history } = setup();
    for (const label of ["a", "b", "c", "d"]) history.record(label, noop, noop);
    const labels: string[] = [];
    for (let step = history.peekUndo(); step; step = history.peekUndo()) {
      labels.push(step.label);
      history.forget(step);
    }
    expect(labels).toEqual(["d", "c", "b"]);
  });

  it("restarts the window when a change is undone, for redoing it", () => {
    const { history, tick } = setup();
    const step = history.record("change", noop, noop);
    tick(14 * 60_000);
    history.markUndone(step);
    tick(14 * 60_000);
    expect(history.peekRedo()?.label).toBe("change");
  });
});

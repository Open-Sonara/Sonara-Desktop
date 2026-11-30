/** One change that can be taken back (and made again). */
export interface UndoStep {
  id: number;
  /** What was done, e.g. "Remove 3 songs from Road trip". */
  label: string;
  /** When it was done (or last undone or redone). */
  at: number;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

export interface HistoryOptions {
  /** How long a change can be undone, in milliseconds. */
  windowMs: number;
  /** How many changes are kept. */
  max: number;
  now?: () => number;
}

/**
 * Undo and redo stacks for this session's changes. Changes older than `windowMs` can't be undone or redone; the
 * history isn't kept when the app closes. A new change clears what could be redone.
 */
export function createHistory({ windowMs, max, now = Date.now }: HistoryOptions) {
  let done: UndoStep[] = [];
  let undone: UndoStep[] = [];
  let nextId = 1;
  const fresh = (step: UndoStep) => now() - step.at <= windowMs;
  const prune = () => {
    done = done.filter(fresh).slice(-max);
    undone = undone.filter(fresh).slice(-max);
  };

  return {
    record(label: string, undo: () => Promise<void>, redo: () => Promise<void>): UndoStep {
      const step = { id: nextId++, label, at: now(), undo, redo };
      done.push(step);
      undone = [];
      prune();
      return step;
    },
    /** The change Ctrl+Z takes back, if any. */
    peekUndo(): UndoStep | null {
      prune();
      return done.at(-1) ?? null;
    },
    peekRedo(): UndoStep | null {
      prune();
      return undone.at(-1) ?? null;
    },
    /** A change still in the history (for an Undo button that may outlive it). */
    find(id: number): UndoStep | null {
      prune();
      return done.find((s) => s.id === id) ?? null;
    },
    /** Moves a change to the redo stack once it was undone. */
    markUndone(step: UndoStep): void {
      done = done.filter((s) => s.id !== step.id);
      undone.push({ ...step, at: now() });
    },
    markRedone(step: UndoStep): void {
      undone = undone.filter((s) => s.id !== step.id);
      done.push({ ...step, at: now() });
    },
    /** Drops a change that couldn't be undone or redone. */
    forget(step: UndoStep): void {
      done = done.filter((s) => s.id !== step.id);
      undone = undone.filter((s) => s.id !== step.id);
    },
    clear(): void {
      done = [];
      undone = [];
    },
  };
}

export type History = ReturnType<typeof createHistory>;

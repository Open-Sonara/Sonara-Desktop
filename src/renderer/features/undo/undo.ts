import { useEffect } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/api/errors";
import { isTypingTarget } from "@/lib/player/shortcuts";
import { createHistory, type UndoStep } from "./history";

/** How long a change can be undone. */
export const UNDO_MINUTES = 15;

const history = createHistory({ windowMs: UNDO_MINUTES * 60_000, max: 50 });

/**
 * Undo and redo run one after another: Ctrl+Y pressed while an undo still waits for the server redoes it once it is
 * done (instead of finding nothing to redo yet).
 */
let queue: Promise<void> = Promise.resolve();
function inTurn(task: () => Promise<void>): Promise<void> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Thrown by an undo or redo that can't be done any more (the playlist changed meanwhile…), with the reason. */
export class UndoConflict extends Error {}

/**
 * Records a change that can be undone (Ctrl+Z, or the toast's Undo button when `notify`) and redone (Ctrl+Y).
 * `label` says what was done, in the past tense: "Removed 3 songs from Road trip".
 */
export function recordChange(label: string, undo: () => Promise<void>, redo: () => Promise<void>, { notify = false } = {}): void {
  const step = history.record(label, undo, redo);
  if (notify) toast.success(label, { action: { label: "Undo", onClick: () => void undoStep(step.id) } });
}

/**
 * Makes a change that can be undone. It's in the history from the start, and it runs in turn with undo and redo, so a
 * Ctrl+Z pressed while it still waits for the server takes back this change once it's done (not the one before).
 * `run` may return the label to show instead (with the real count, say), or null when nothing changed (then nothing
 * is recorded). With `notify`, a toast says what was done, with an Undo button. Throws when `run` fails.
 */
export async function change(
  label: string,
  run: () => Promise<string | null | void>,
  undo: () => Promise<void>,
  redo: () => Promise<void>,
  { notify = false } = {},
): Promise<boolean> {
  const step = history.record(label, undo, redo);
  let recorded = true;
  await inTurn(async () => {
    try {
      const outcome = await run();
      if (outcome === null) {
        history.forget(step);
        recorded = false;
      } else if (typeof outcome === "string") step.label = outcome;
    } catch (error) {
      history.forget(step);
      throw error;
    }
  });
  if (recorded && notify) toast.success(step.label, { action: { label: "Undo", onClick: () => void undoStep(step.id) } });
  return recorded;
}

async function perform(step: UndoStep, direction: "undo" | "redo"): Promise<void> {
  try {
    await (direction === "undo" ? step.undo() : step.redo());
    if (direction === "undo") {
      history.markUndone(step);
      toast.success(`Undone: ${step.label}`, { action: { label: "Redo", onClick: () => void redoLast() } });
    } else {
      history.markRedone(step);
      toast.success(`Redone: ${step.label}`, { action: { label: "Undo", onClick: () => void undoStep(step.id) } });
    }
  } catch (error) {
    history.forget(step);
    toast.error(errorMessage(error, direction === "undo" ? `Couldn’t undo: ${step.label}` : `Couldn’t redo: ${step.label}`));
  }
}

/** Takes back the latest change (Ctrl+Z). */
export function undoLast(): Promise<void> {
  return inTurn(async () => {
    const step = history.peekUndo();
    if (!step) {
      toast.info(`Nothing to undo. Changes can be undone for ${UNDO_MINUTES} minutes.`);
      return;
    }
    await perform(step, "undo");
  });
}

/** Takes back one change (a toast's Undo button), if it can still be undone. */
export function undoStep(id: number): Promise<void> {
  return inTurn(async () => {
    const step = history.find(id);
    if (!step) {
      toast.info(`That can’t be undone any more: changes can be undone for ${UNDO_MINUTES} minutes.`);
      return;
    }
    await perform(step, "undo");
  });
}

/** Makes the last undone change again (Ctrl+Y or Ctrl+Shift+Z). */
export function redoLast(): Promise<void> {
  return inTurn(async () => {
    const step = history.peekRedo();
    if (!step) {
      toast.info("Nothing to redo.");
      return;
    }
    await perform(step, "redo");
  });
}

/**
 * Ctrl+Z undoes and Ctrl+Y (or Ctrl+Shift+Z) redoes, outside text fields (they keep their own undo). The history
 * belongs to this sign-in: it's cleared when the player closes (signing out, another server).
 */
export function useUndoShortcuts(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        void undoLast();
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        void redoLast();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      history.clear();
    };
  }, []);
}

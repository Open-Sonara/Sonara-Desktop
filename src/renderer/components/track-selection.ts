/** Selected rows of a song list, and the row a Shift+click range starts from. */
export interface Selection {
  rows: ReadonlySet<number>;
  anchor: number | null;
}

export const noSelection: Selection = { rows: new Set(), anchor: null };

/**
 * A click on row `index`: on its own it selects just that row; with Ctrl (⌘ on a Mac) it adds or removes the row;
 * with Shift it selects every row from the last clicked one (with Ctrl+Shift, in addition to what's selected).
 */
export function clickSelection(selection: Selection, index: number, keys: { ctrl: boolean; shift: boolean }): Selection {
  if (keys.shift && selection.anchor !== null) {
    const rows = new Set(keys.ctrl ? selection.rows : []);
    const [from, to] = selection.anchor < index ? [selection.anchor, index] : [index, selection.anchor];
    for (let i = from; i <= to; i += 1) rows.add(i);
    return { rows, anchor: selection.anchor };
  }
  if (keys.ctrl) {
    const rows = new Set(selection.rows);
    if (rows.has(index)) rows.delete(index);
    else rows.add(index);
    return { rows, anchor: index };
  }
  return { rows: new Set([index]), anchor: index };
}

/** Every row (Ctrl+A). */
export function selectAll(count: number): Selection {
  return { rows: new Set(Array.from({ length: count }, (_, i) => i)), anchor: count > 0 ? 0 : null };
}

/** The selected rows, top to bottom. */
export function selectedRows(selection: Selection): number[] {
  return [...selection.rows].sort((a, b) => a - b);
}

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

/**
 * The same songs selected after the list changed (moved, filtered, more loaded): rows are found again by their key
 * (a playlist entry's or queue entry's id, else the track's), so a moved selection stays selected and can be moved
 * again. Songs no longer in the list drop out; nothing left means nothing selected.
 */
export function remapSelection(selection: Selection, before: readonly string[], after: readonly string[]): Selection {
  const chosen = new Set([...selection.rows].map((i) => before[i]).filter((key): key is string => key !== undefined));
  if (chosen.size === 0) return noSelection;
  const rows = new Set<number>();
  after.forEach((key, i) => {
    if (chosen.has(key)) rows.add(i);
  });
  if (rows.size === 0) return noSelection;
  const anchorKey = selection.anchor !== null ? before[selection.anchor] : undefined;
  const anchor = anchorKey !== undefined ? after.indexOf(anchorKey) : -1;
  return { rows, anchor: anchor >= 0 ? anchor : Math.min(...rows) };
}

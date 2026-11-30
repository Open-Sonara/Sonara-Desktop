import type { WindowBounds } from "./settings";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface InitialBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

export const DEFAULT_SIZE = { width: 1280, height: 820 };
export const MIN_SIZE = { width: 380, height: 520 };

function overlap(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
}

/**
 * Where the window opens: where it was last time, unless that spot is no longer on any screen (a monitor was
 * unplugged), in which case it keeps its size and opens centred. `workAreas[0]` is the primary display.
 */
export function initialBounds(saved: WindowBounds | null, workAreas: readonly Rect[]): InitialBounds {
  const primary = workAreas[0] ?? { x: 0, y: 0, width: DEFAULT_SIZE.width, height: DEFAULT_SIZE.height };
  if (!saved) {
    return {
      width: Math.max(MIN_SIZE.width, Math.min(DEFAULT_SIZE.width, Math.round(primary.width * 0.9))),
      height: Math.max(MIN_SIZE.height, Math.min(DEFAULT_SIZE.height, Math.round(primary.height * 0.9))),
      maximized: false,
    };
  }
  // The top strip (where the title bar is) has to be reachable, or the window can't be moved back.
  const titleBar: Rect = { x: saved.x, y: saved.y, width: saved.width, height: 40 };
  const home = workAreas.find((area) => {
    const o = overlap(titleBar, area);
    return o.width >= 100 && o.height >= 20;
  });
  const area = home ?? primary;
  const width = Math.max(MIN_SIZE.width, Math.min(saved.width, area.width));
  const height = Math.max(MIN_SIZE.height, Math.min(saved.height, area.height));
  if (!home) return { width, height, maximized: saved.maximized };
  return { x: saved.x, y: saved.y, width, height, maximized: saved.maximized };
}

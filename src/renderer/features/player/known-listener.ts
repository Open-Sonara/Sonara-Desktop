import { safeStorage } from "@/lib/utils/safe-storage";

/**
 * Who was last signed in on each server, so that plays have an owner when the app starts without reaching it: the
 * server can't say then, and they're only ever sent for the account they belong to. Ids only; forgotten on sign-out.
 */
export interface KnownListener {
  id: string;
  /** What the server understands about plays (`features.playback_events`). */
  version: number;
}

const KEY = "sonara.desktop.listeners";

function all(): Record<string, KnownListener> {
  try {
    const stored: unknown = JSON.parse(safeStorage.getItem(KEY) ?? "{}");
    return stored && typeof stored === "object" ? (stored as Record<string, KnownListener>) : {};
  } catch {
    return {};
  }
}

export function knownListener(origin: string): KnownListener | null {
  const known = all()[origin];
  return known && typeof known.id === "string" && typeof known.version === "number" ? known : null;
}

export function rememberListener(origin: string, listener: KnownListener | null): void {
  const listeners = all();
  if (listener) listeners[origin] = listener;
  else delete listeners[origin];
  safeStorage.setItem(KEY, JSON.stringify(listeners));
}

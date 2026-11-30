import type { AppState } from "./api";

let current: AppState | null = null;

/** Kept up to date by the app state provider, for code outside React (the Connect socket, the device name). */
export function setCurrentAppState(state: AppState | null): void {
  current = state;
}

export function currentAppState(): AppState | null {
  return current;
}

/** Where Sonara Connect's socket goes: the connected server (the page itself is sonara-app://app). */
export function serverLocation(): Pick<Location, "protocol" | "host"> {
  const origin = current?.server?.origin;
  if (!origin) return { protocol: "https:", host: "invalid.localhost" };
  const url = new URL(origin);
  return { protocol: url.protocol, host: url.host };
}

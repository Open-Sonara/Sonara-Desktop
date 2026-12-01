import type { OfflineState, OfflineUser, TrackDownload } from "../../main/offline-store";
import type { OfflineKind, OfflineQuality } from "@/lib/offline/bookkeeping";
import type { Track } from "@/lib/player/types";
import type { AppPreference, AppState, ConnectResult, PlaybackCommand, PlaybackState, PresenceState } from "../../shared/ipc";
export type { DiscordStatus } from "../../shared/ipc";

export type { AppState, ConnectResult, OfflineState, PlaybackCommand, PlaybackState, TrackDownload };

export interface OfflineSaveRequest {
  kind: OfflineKind;
  id: string | null;
  name: string;
  artworkUrl: string | null;
  tracks: Track[];
  quality: OfflineQuality;
  formats: string[];
  user: OfflineUser;
}

/** What the preload script exposes as `window.sonaraDesktop` (src/preload/index.ts). */
export interface DesktopApi {
  state(): Promise<AppState>;
  onChanged(handler: (state: AppState) => void): () => void;
  onNavigate(handler: (route: string) => void): () => void;
  connect(input: string): Promise<ConnectResult>;
  useServer(origin: string): Promise<AppState>;
  removeServer(origin: string): Promise<AppState>;
  signInWithBrowser(): Promise<{ ok: boolean }>;
  signOut(): Promise<AppState>;
  setPlayback(state: PlaybackState): void;
  /** What Discord shows (null: nothing playing). */
  setPresence(state: PresenceState | null): void;
  onCommand(handler: (command: PlaybackCommand) => void): () => void;
  openExternal(url: string): void;
  setPreference(name: AppPreference, value: boolean): Promise<AppState>;
  checkForUpdates(): void;
  /** A desktop notification (shown only while the window isn't in front), with a PNG data URL as its picture. */
  notify(title: string, body: string, icon?: string | null): void;
  /** Restarts the app (for settings that apply on start). */
  relaunch(): void;
  offline: {
    state(): Promise<OfflineState>;
    onChanged(handler: (state: OfflineState) => void): () => void;
    /** How far each song in a running download is (often, while downloading). */
    onProgress(handler: (progress: Record<string, TrackDownload>) => void): () => void;
    save(request: OfflineSaveRequest): void;
    remove(key: string): Promise<void>;
    clear(): Promise<void>;
    openFolder(): void;
  };
}

declare global {
  interface Window {
    sonaraDesktop?: DesktopApi;
  }
}

const unavailable = () => Promise.reject(new Error("Sonara's desktop app isn't available here."));

/** Outside the app (unit tests), a stand-in that answers nothing. */
const missing: DesktopApi = {
  state: unavailable,
  onChanged: () => () => {},
  onNavigate: () => () => {},
  connect: unavailable,
  useServer: unavailable,
  removeServer: unavailable,
  signInWithBrowser: unavailable,
  signOut: unavailable,
  setPlayback: () => {},
  setPresence: () => {},
  onCommand: () => () => {},
  openExternal: () => {},
  setPreference: unavailable,
  checkForUpdates: () => {},
  notify: () => {},
  relaunch: () => {},
  offline: { state: unavailable, onChanged: () => () => {}, onProgress: () => () => {}, save: () => {}, remove: unavailable, clear: unavailable, openFolder: () => {} },
};

export function desktop(): DesktopApi {
  return typeof window !== "undefined" && window.sonaraDesktop ? window.sonaraDesktop : missing;
}

/** Opens a web page in the person's browser (the player never navigates away). */
export function openExternal(url: string): void {
  desktop().openExternal(url);
}

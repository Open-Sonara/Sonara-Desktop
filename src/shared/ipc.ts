/**
 * IPC between the main process and the player (the app's own page at `sonara-app://app/`). The main process answers
 * only that page's main frame. Shared by main, preload and the player.
 */

export const Channels = {
  state: "app:state",
  changed: "app:changed",
  navigate: "app:navigate",
  connect: "app:connect",
  useServer: "app:use-server",
  removeServer: "app:remove-server",
  signInWithBrowser: "app:sign-in-browser",
  signOut: "app:sign-out",
  setPlayback: "app:playback",
  command: "app:command",
  openExternal: "app:open-external",
  setPreference: "app:set-preference",
  checkForUpdates: "app:check-updates",
  offlineState: "offline:state",
  offlineChanged: "offline:changed",
  offlineProgress: "offline:progress",
  offlineSave: "offline:save",
  offlineRemove: "offline:remove",
  offlineClear: "offline:clear",
  offlineOpenFolder: "offline:open-folder",
  notify: "app:notify",
  relaunch: "app:relaunch",
  setPresence: "app:presence",
} as const;

export interface SavedServer {
  /** `https://music.example.com` (an origin: scheme, host and port, no path). */
  origin: string;
  /** The Sonara version the server reported the last time this app checked it. */
  version: string | null;
  addedAt: string;
  lastUsedAt: string | null;
}

export type ConnectFailureKind = "invalid" | "unreachable" | "certificate" | "not-sonara" | "unsupported" | "server-error";

export interface ConnectFailure {
  ok: false;
  kind: ConnectFailureKind;
  /** One or two sentences for the person, saying what to check. */
  message: string;
}

export interface ConnectSuccess {
  ok: true;
  origin: string;
  version: string;
}

export type ConnectResult = ConnectFailure | ConnectSuccess;

export type UpdateState =
  | { status: "unsupported" }
  | { status: "idle" }
  | { status: "checking" }
  | { status: "downloading"; version: string }
  | { status: "ready"; version: string };

/** Everything the player needs to know about the app and the connected server. */
export interface AppState {
  appVersion: string;
  platform: NodeJS.Platform;
  platformName: string;
  /** The computer's name, for the Connect device. */
  deviceName: string;
  /** The connected server, or null before one is chosen. */
  server: { origin: string; version: string | null } | null;
  /** A session token is stored for the server (it may still have expired: the API decides). */
  signedIn: boolean;
  servers: SavedServer[];
  /** An address handed over by a `sonara://connect` link or the installer, waiting for the person to confirm. */
  prefill: string | null;
  preferences: { closeToTray: boolean; openAtLogin: boolean; openAtLoginSupported: boolean; hardwareAcceleration: boolean; discordPresence: boolean; discordCover: boolean };
  /** Showing what’s playing on Discord: offered when the app knows Sonara’s Discord application. */
  discord: { available: boolean; status: DiscordStatus };
  /** Hardware acceleration was changed since the app started: it applies after a restart. */
  restartNeeded: boolean;
  update: UpdateState;
}

/** What the player reports about playback, for the tray menu and the taskbar buttons. */
export interface PlaybackState {
  available: boolean;
  playing: boolean;
  canPrevious: boolean;
  canNext: boolean;
  title: string | null;
  artist: string | null;
  /** The other device's name while this player works as its remote. */
  device: string | null;
}

export type PlaybackCommand = "toggle" | "next" | "previous";

export type AppPreference = "closeToTray" | "openAtLogin" | "hardwareAcceleration" | "discordPresence" | "discordCover";

/** Where the Discord status stands: turned off, reaching Discord, shown, Discord not open on this computer… */
export type DiscordStatus = "off" | "unavailable" | "connecting" | "connected" | "not-running" | "error";

/** What the player reports for the Discord status: the song playing (on this computer or a device it controls). */
export interface PresenceState {
  playing: boolean;
  title: string | null;
  artist: string | null;
  album: string | null;
  durationMs: number | null;
  /** Where the song was when this was sent (Discord counts on from there). */
  positionMs: number | null;
  /** The cover as a public https link Discord can load (the server's signed cover link), or null for Sonara's icon. */
  imageUrl: string | null;
}

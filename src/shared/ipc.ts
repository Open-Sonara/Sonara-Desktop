/**
 * IPC channels and payloads shared by the main process and the preload script.
 *
 * Two pages talk to the main process:
 * - the server picker, a local page served from `sonara-app://app/`;
 * - the Sonara web UI of the server the person connected to (the "web bridge", see docs/BRIDGE.md).
 *
 * The main process checks the sender of every message: picker channels answer only the picker page, bridge channels
 * only the main frame of the connected server's origin.
 */

export const Channels = {
  pickerState: "picker:state",
  pickerConnect: "picker:connect",
  pickerRemove: "picker:remove",
  bridgeInfo: "desktop:info",
  bridgePlayback: "desktop:playback",
  bridgeCommand: "desktop:command",
} as const;

/** Bumped only for changes the web UI has to know about (it checks `version === 1`). */
export const BRIDGE_VERSION = 1;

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

export interface PickerState {
  appVersion: string;
  platformName: string;
  servers: SavedServer[];
  current: string | null;
  /** Shown when the last attempt to open a server failed (on launch, or after it stopped answering). */
  failure: { origin: string; kind: ConnectFailureKind; message: string } | null;
  /** An address handed over by a `sonara://connect` link, waiting for the person to confirm it. */
  prefill: string | null;
}

export interface BridgeInfo {
  version: number;
  platform: NodeJS.Platform;
  appVersion: string;
  deviceName: string;
  clientName: string;
}

/** What the web UI reports about playback, for the tray menu and the taskbar buttons. */
export interface PlaybackState {
  /** There is something to play: a queue here, or a track on the device this one controls. */
  available: boolean;
  playing: boolean;
  canPrevious: boolean;
  canNext: boolean;
  title: string | null;
  artist: string | null;
  /** The other device's name while this window works as its remote. */
  device: string | null;
}

export type PlaybackCommand = "toggle" | "next" | "previous";

/**
 * The desktop player's version of the web app's `lib/desktop/bridge.ts`, which shared modules import (the Connect
 * device description, the "this computer" wording). Here the player always is the desktop app.
 */
import { desktop } from "@/desktop/api";
import { currentAppState } from "@/desktop/server";

export type DesktopCommand = "toggle" | "next" | "previous";

export interface DesktopPlayback {
  available: boolean;
  playing: boolean;
  canPrevious: boolean;
  canNext: boolean;
  title: string | null;
  artist: string | null;
  device: string | null;
}

export interface SonaraDesktopBridge {
  version: 1;
  platform: string;
  appVersion: string;
  deviceName: string;
  clientName: string;
  setPlayback(state: DesktopPlayback): void;
  onCommand(handler: (command: DesktopCommand) => void): () => void;
}

export const CLIENT_NAME = "Sonara Desktop";

export function desktopBridge(): SonaraDesktopBridge | null {
  const state = currentAppState();
  return {
    version: 1,
    platform: state?.platform ?? "win32",
    appVersion: state?.appVersion ?? "0.0.0",
    deviceName: state?.deviceName ?? "Sonara Desktop",
    clientName: CLIENT_NAME,
    setPlayback: (playback) => desktop().setPlayback(playback),
    onCommand: (handler) => desktop().onCommand(handler),
  };
}

export function inDesktopApp(): boolean {
  return true;
}

export function deviceWords(desktopApp: boolean) {
  return desktopApp
    ? { desktop: true, title: "This computer", where: "this computer", on: "on this computer", software: "this app", Software: "This app" }
    : { desktop: false, title: "This browser", where: "this browser", on: "in this browser", software: "this browser", Software: "This browser" };
}

export interface PlaybackInputs {
  remoteName: string | null;
  remoteState: { track_id?: string | null; playing?: boolean } | null;
  local: { hasQueue: boolean; playing: boolean; canPrevious: boolean; canNext: boolean };
  track: { title: string; artist: string } | null;
}

/** The same rules as the player bar's buttons, so the tray and taskbar offer exactly what the player does. */
export function desktopPlayback({ remoteName, remoteState, local, track }: PlaybackInputs): DesktopPlayback {
  if (remoteName) {
    const available = Boolean(remoteState?.track_id);
    return {
      available,
      playing: available && Boolean(remoteState?.playing),
      canPrevious: available,
      canNext: available,
      title: available ? (track?.title ?? null) : null,
      artist: available ? track?.artist || null : null,
      device: remoteName,
    };
  }
  return {
    available: local.hasQueue,
    playing: local.hasQueue && local.playing,
    canPrevious: local.hasQueue && local.canPrevious,
    canNext: local.hasQueue && local.canNext,
    title: local.hasQueue ? (track?.title ?? null) : null,
    artist: local.hasQueue ? track?.artist || null : null,
    device: null,
  };
}

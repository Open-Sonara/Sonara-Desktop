import type { MenuItemConstructorOptions } from "electron";
import type { PlaybackState } from "../shared/ipc";
import { nowPlayingLine } from "./playback";

export type UpdateStatus =
  | { status: "unsupported" }
  | { status: "idle" }
  | { status: "checking" }
  | { status: "downloading"; version: string }
  | { status: "ready"; version: string };

export interface TrayModel {
  playback: PlaybackState | null;
  closeToTray: boolean;
  openAtLogin: boolean;
  /** "Open at sign-in" needs an installed app (a development build would register electron.exe). */
  openAtLoginSupported: boolean;
  update: UpdateStatus;
}

export interface TrayActions {
  show(): void;
  command(command: "toggle" | "next" | "previous"): void;
  changeServer(): void;
  setCloseToTray(value: boolean): void;
  setOpenAtLogin(value: boolean): void;
  checkForUpdates(): void;
  restartToUpdate(): void;
  quit(): void;
}

function playbackItems(playback: PlaybackState | null, actions: TrayActions): MenuItemConstructorOptions[] {
  // Only once the web UI reports playback (servers from before the desktop bridge never do), so the
  // controls are never shown without something behind them.
  if (!playback?.available) return [];
  const line = nowPlayingLine(playback) ?? "Nothing playing";
  const items: MenuItemConstructorOptions[] = [{ label: line.replace(/&/g, "&&"), enabled: false }];
  if (playback.device) items.push({ label: `Playing on ${playback.device.replace(/&/g, "&&")}`, enabled: false });
  items.push(
    { label: playback.playing ? "Pause" : "Play", click: () => actions.command("toggle") },
    { label: "Previous", enabled: playback.canPrevious, click: () => actions.command("previous") },
    { label: "Next", enabled: playback.canNext, click: () => actions.command("next") },
    { type: "separator" },
  );
  return items;
}

function updateItems(update: UpdateStatus, actions: TrayActions): MenuItemConstructorOptions[] {
  switch (update.status) {
    case "unsupported":
      return [];
    case "checking":
      return [{ label: "Checking for updates…", enabled: false }];
    case "downloading":
      return [{ label: `Downloading Sonara ${update.version}…`, enabled: false }];
    case "ready":
      return [{ label: `Restart to update to ${update.version}`, click: () => actions.restartToUpdate() }];
    default:
      return [{ label: "Check for updates", click: () => actions.checkForUpdates() }];
  }
}

export function trayMenuTemplate(model: TrayModel, actions: TrayActions): MenuItemConstructorOptions[] {
  return [
    ...playbackItems(model.playback, actions),
    { label: "Show Sonara", click: () => actions.show() },
    { label: "Change server…", click: () => actions.changeServer() },
    { type: "separator" },
    {
      label: "Keep running in the tray when closed",
      type: "checkbox",
      checked: model.closeToTray,
      click: (item) => actions.setCloseToTray(item.checked),
    },
    ...(model.openAtLoginSupported
      ? [
          {
            label: "Open when you sign in",
            type: "checkbox" as const,
            checked: model.openAtLogin,
            click: (item: { checked: boolean }) => actions.setOpenAtLogin(item.checked),
          },
        ]
      : []),
    { type: "separator" },
    ...updateItems(model.update, actions),
    { label: "Quit Sonara", click: () => actions.quit() },
  ];
}

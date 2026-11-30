import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, nativeImage, nativeTheme, type BrowserWindow, type NativeImage, type ThumbarButton } from "electron";
import type { PlaybackCommand, PlaybackState } from "../../shared/ipc";

/** Matches `appId` in electron-builder.yml: Windows groups the taskbar button, notifications and media overlay by it. */
export const APP_USER_MODEL_ID = "com.opensonara.desktop";

export function setAppUserModelId(): void {
  // A development build runs electron.exe, which has no Start menu shortcut with this id; notifications need the
  // executable path there instead.
  app.setAppUserModelId(app.isPackaged ? APP_USER_MODEL_ID : process.execPath);
}

/**
 * The address given to the installer (`Sonara-Setup.exe /S /SERVER=https://music.example.com`), which the
 * installer writes next to Sonara.exe. Read once at start; settings remember that it was applied.
 */
export function readInstallerPreset(): string | null {
  if (!app.isPackaged) return null;
  try {
    // trim() also drops a byte-order mark.
    const value = readFileSync(join(dirname(process.execPath), "server-preset.txt"), "utf8").trim();
    return value && value.length <= 2048 ? value : null;
  } catch {
    return null;
  }
}

type Icons = Record<"previous" | "play" | "pause" | "next", NativeImage>;
const icons = new Map<"dark" | "light", Icons>();

/** White glyphs on a dark taskbar, dark ones on a light taskbar (the taskbar can differ from the app's theme). */
function loadIcons(assetsDir: string): Icons {
  const variant = nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? "dark" : "light";
  let set = icons.get(variant);
  if (!set) {
    const load = (name: string) => nativeImage.createFromPath(join(assetsDir, `thumbar-${name}-${variant}.png`));
    set = { previous: load("previous"), play: load("play"), pause: load("pause"), next: load("next") };
    icons.set(variant, set);
  }
  return set;
}

/**
 * Previous, play/pause and next under the taskbar thumbnail. Shown only while the web UI reports playback, so a
 * server without the desktop bridge never gets buttons that do nothing.
 */
export function setTaskbarButtons(
  window: BrowserWindow,
  playback: PlaybackState | null,
  assetsDir: string,
  onCommand: (command: PlaybackCommand) => void,
): void {
  if (process.platform !== "win32" || window.isDestroyed()) return;
  if (!playback?.available) {
    window.setThumbarButtons([]);
    return;
  }
  const i = loadIcons(assetsDir);
  const buttons: ThumbarButton[] = [
    {
      tooltip: "Previous",
      icon: i.previous,
      flags: playback.canPrevious ? ["enabled"] : ["disabled"],
      click: () => onCommand("previous"),
    },
    {
      tooltip: playback.playing ? "Pause" : "Play",
      icon: playback.playing ? i.pause : i.play,
      flags: ["enabled"],
      click: () => onCommand("toggle"),
    },
    {
      tooltip: "Next",
      icon: i.next,
      flags: playback.canNext ? ["enabled"] : ["disabled"],
      click: () => onCommand("next"),
    },
  ];
  window.setThumbarButtons(buttons);
}

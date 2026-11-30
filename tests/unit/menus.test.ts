import type { MenuItemConstructorOptions } from "electron";
import { describe, expect, it, vi } from "vitest";
import type { PlaybackState } from "../../src/shared/ipc";
import { contextMenuTemplate, type ContextMenuActions } from "../../src/main/context-menu";
import { nowPlayingLine, parsePlayback, trayTooltip } from "../../src/main/playback";
import { trayMenuTemplate, type TrayActions, type TrayModel } from "../../src/main/tray-menu";

const PLAYING: PlaybackState = {
  available: true,
  playing: true,
  canPrevious: true,
  canNext: false,
  title: "Midnight & Neon",
  artist: "Aurora Lane",
  device: null,
};

const labels = (items: MenuItemConstructorOptions[]) => items.map((i) => (i.type === "separator" ? "---" : i.label));

describe("parsePlayback", () => {
  it("keeps known fields and cleans text", () => {
    expect(parsePlayback({ available: true, playing: true, canPrevious: 1, canNext: true, title: " A\u0007B ", artist: "x".repeat(500), extra: 1 })).toEqual({
      available: true,
      playing: true,
      canPrevious: false,
      canNext: true,
      title: "A B",
      artist: "x".repeat(200),
      device: null,
    });
  });

  it("turns everything off when nothing is available", () => {
    expect(parsePlayback({ available: false, playing: true, canNext: true })).toMatchObject({ playing: false, canNext: false });
    expect(parsePlayback(null)).toBeNull();
    expect(parsePlayback("playing")).toBeNull();
  });
});

describe("now playing text", () => {
  it("builds the line and the tooltip", () => {
    expect(nowPlayingLine(PLAYING)).toBe("Midnight & Neon — Aurora Lane");
    expect(trayTooltip(null)).toBe("Sonara");
    expect(trayTooltip({ ...PLAYING, device: "Kitchen" })).toBe("Sonara — Midnight & Neon — Aurora Lane (on Kitchen)");
    expect(trayTooltip({ ...PLAYING, title: "t".repeat(300) }).length).toBe(127);
  });
});

function trayActions(): TrayActions {
  return {
    show: vi.fn(),
    command: vi.fn(),
    changeServer: vi.fn(),
    setCloseToTray: vi.fn(),
    setOpenAtLogin: vi.fn(),
    checkForUpdates: vi.fn(),
    restartToUpdate: vi.fn(),
    quit: vi.fn(),
  };
}

const MODEL: TrayModel = { playback: null, closeToTray: true, openAtLogin: false, openAtLoginSupported: true, update: { status: "idle" } };

describe("trayMenuTemplate", () => {
  it("has no playback controls until the web UI reports playback", () => {
    expect(labels(trayMenuTemplate(MODEL, trayActions()))).toEqual([
      "Show Sonara",
      "Change server…",
      "---",
      "Keep running in the tray when closed",
      "Open when you sign in",
      "---",
      "Check for updates",
      "Quit Sonara",
    ]);
  });

  it("shows what's playing and the controls", () => {
    const actions = trayActions();
    const items = trayMenuTemplate({ ...MODEL, playback: PLAYING }, actions);
    expect(labels(items).slice(0, 4)).toEqual(["Midnight && Neon — Aurora Lane", "Pause", "Previous", "Next"]);
    expect(items[3]!.enabled).toBe(false);
    (items[1]!.click as () => void)();
    expect(actions.command).toHaveBeenCalledWith("toggle");
  });

  it("follows the update status and hides what a development build can't do", () => {
    const items = trayMenuTemplate({ ...MODEL, openAtLoginSupported: false, update: { status: "ready", version: "0.2.0" } }, trayActions());
    expect(labels(items)).toContain("Restart to update to 0.2.0");
    expect(labels(items)).not.toContain("Open when you sign in");
    expect(labels(trayMenuTemplate({ ...MODEL, update: { status: "unsupported" } }, trayActions()))).not.toContain("Check for updates");
  });
});

function contextActions(): ContextMenuActions {
  return {
    replaceMisspelling: vi.fn(),
    addToDictionary: vi.fn(),
    openExternal: vi.fn(),
    copyText: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    reload: vi.fn(),
    backToServer: vi.fn(),
    changeServer: vi.fn(),
  };
}

const PARAMS = {
  isEditable: false,
  selectionText: "",
  linkURL: "",
  misspelledWord: "",
  dictionarySuggestions: [] as string[],
  editFlags: { canUndo: false, canRedo: false, canCut: false, canCopy: false, canPaste: false, canDelete: false, canSelectAll: false, canEditRichly: false },
};
const STATE = { canGoBack: true, canGoForward: false, offServer: false, onPicker: false };

describe("contextMenuTemplate", () => {
  it("offers spelling fixes and editing in text fields", () => {
    const items = contextMenuTemplate(
      { ...PARAMS, isEditable: true, misspelledWord: "Sonaraa", dictionarySuggestions: ["Sonora"], editFlags: { ...PARAMS.editFlags, canPaste: true } },
      { ...STATE, onPicker: true },
      contextActions(),
    );
    expect(labels(items)).toEqual(["Sonora", "Add to dictionary", "---", "Cut", "Copy", "Paste", "Select all"]);
  });

  it("offers link actions, navigation and a way back from a sign-in page", () => {
    const actions = contextActions();
    const items = contextMenuTemplate({ ...PARAMS, linkURL: "https://musicbrainz.org/" }, { ...STATE, offServer: true }, actions);
    expect(labels(items)).toEqual([
      "Open link in browser",
      "Copy link address",
      "---",
      "Back",
      "Forward",
      "Reload",
      "Back to Sonara",
      "---",
      "Change server…",
    ]);
    (items[0]!.click as () => void)();
    expect(actions.openExternal).toHaveBeenCalledWith("https://musicbrainz.org/");
  });

  it("ignores links that aren't web pages", () => {
    expect(labels(contextMenuTemplate({ ...PARAMS, linkURL: "javascript:void(0)" }, STATE, contextActions()))).not.toContain("Open link in browser");
  });
});

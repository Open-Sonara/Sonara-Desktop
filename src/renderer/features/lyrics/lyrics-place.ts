import { useAppPrefs } from "@/features/settings/app-prefs";
import { back, navigate, splitPath } from "@/router";
import { useUiStore } from "@/stores/ui-store";

/** The lyrics in the middle, between Your Library and the side panel. */
export const LYRICS_PATH = "/lyrics";

/** Whether the lyrics page was opened in this window (so leaving it goes back to the page before). */
let openedHere = false;

function onLyricsPage(): boolean {
  return splitPath(window.location.hash.replace(/^#/, "") || "/").pathname === LYRICS_PATH;
}

function openLyricsPage(): void {
  // The side panel stays open, on the queue instead of the same lyrics twice.
  const ui = useUiStore.getState();
  if (ui.rightPanelOpen && ui.rightPanelTab === "lyrics") ui.openRightPanel("queue");
  if (onLyricsPage()) return;
  openedHere = true;
  navigate(LYRICS_PATH);
}

function leaveLyricsPage(): void {
  if (!onLyricsPage()) return;
  if (openedHere) back();
  else navigate("/", { replace: true });
  openedHere = false;
}

/** Moves the lyrics to the middle, and the Lyrics button shows them there from now on. */
export function showLyricsInMiddle(): void {
  useAppPrefs.getState().set({ lyricsPlace: "middle" });
  openLyricsPage();
}

/** Moves the lyrics to the side panel, and the Lyrics button shows them there from now on. */
export function showLyricsInPanel(): void {
  useAppPrefs.getState().set({ lyricsPlace: "panel" });
  useUiStore.getState().openRightPanel("lyrics");
  leaveLyricsPage();
}

/** The Lyrics button: shows the lyrics where the listener keeps them, or hides them (also the ones in the middle). */
export function toggleLyrics(): void {
  if (onLyricsPage()) leaveLyricsPage();
  else if (useAppPrefs.getState().lyricsPlace === "middle") openLyricsPage();
  else useUiStore.getState().toggleRightPanel("lyrics");
}

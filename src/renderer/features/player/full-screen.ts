import { useUiStore } from "@/stores/ui-store";

/** Whether the window went full screen from Now Playing's button (closing Now Playing then leaves it too). */
let fromNowPlaying = false;

/** Opens Now Playing over the app's window (the window keeps its size). */
export function openNowPlaying(): void {
  useUiStore.getState().setFullScreenPlayerOpen(true);
}

/** Closes Now Playing; a full screen it started ends with it. */
export function closeNowPlaying(): void {
  useUiStore.getState().setFullScreenPlayerOpen(false);
  if (fromNowPlaying && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  fromNowPlaying = false;
}

export function toggleNowPlaying(): void {
  if (useUiStore.getState().fullScreenPlayerOpen) closeNowPlaying();
  else openNowPlaying();
}

/** The window in full screen, or back (F11, or the button in Now Playing). */
export function toggleWindowFullScreen(options: { fromNowPlaying?: boolean } = {}): void {
  if (document.fullscreenElement) {
    fromNowPlaying = false;
    void document.exitFullscreen().catch(() => undefined);
    return;
  }
  fromNowPlaying = Boolean(options.fromNowPlaying);
  void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

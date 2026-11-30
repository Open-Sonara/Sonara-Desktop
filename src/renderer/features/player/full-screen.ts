import { useUiStore } from "@/stores/ui-store";

/** Whether the window went full screen from Now Playing's button (closing Now Playing then leaves it too). */
let fromNowPlaying = false;

/**
 * The full-screen change in progress. The window reports full screen before the page does (`fullscreenElement` is set
 * once the window got there), so a toggle waits for the one before it: F11 pressed again while the window is still
 * going full screen takes it back out instead of asking for full screen a second time.
 */
let transition: Promise<void> = Promise.resolve();

/** How long a change may take before the next toggle stops waiting for it. */
const SETTLE_MS = 3000;

function settled(change: Promise<void> | undefined): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SETTLE_MS);
  });
  return Promise.race([(change ?? Promise.resolve()).catch(() => undefined), timeout]).finally(() => clearTimeout(timer));
}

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
  transition = transition.then(() => {
    if (document.fullscreenElement) {
      fromNowPlaying = false;
      return settled(document.exitFullscreen());
    }
    fromNowPlaying = Boolean(options.fromNowPlaying);
    return settled(document.documentElement.requestFullscreen?.());
  });
}

/** Resolves once the full-screen changes asked for so far are done (or stopped being waited for). */
export function fullScreenSettled(): Promise<void> {
  return transition;
}

import { useUiStore } from "@/stores/ui-store";

/** Now Playing over the whole screen: the view, and the window in full screen. */
export function enterFullScreen(): void {
  useUiStore.getState().setFullScreenPlayerOpen(true);
  if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
}

/** Back to the normal player: the view closes and the window leaves full screen. */
export function exitFullScreen(): void {
  useUiStore.getState().setFullScreenPlayerOpen(false);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

export function toggleFullScreen(): void {
  if (useUiStore.getState().fullScreenPlayerOpen) exitFullScreen();
  else enterFullScreen();
}

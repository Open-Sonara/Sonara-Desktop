import { useEffect, useRef } from "react";
import { sendRemoteCommand, useDisplayedTrack, useRemoteState } from "@/components/connect/use-remote";
import { desktop, type PlaybackCommand } from "@/desktop/api";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { changeVolume } from "@/features/player/actions";
import { isTypingTarget } from "@/lib/player/shortcuts";
import { desktopPlayback } from "@/lib/desktop/bridge";
import { artistNames } from "@/lib/player/types";
import { selectRemoteDevice, useConnectStore } from "@/stores/connect-store";
import { selectCanNext, selectCanPrevious, selectHasQueue, usePlayerStore } from "@/stores/player-store";

function runCommand(command: PlaybackCommand): void {
  if (selectRemoteDevice(useConnectStore.getState())) {
    sendRemoteCommand(command);
    return;
  }
  const player = usePlayerStore.getState();
  if (command === "toggle") player.togglePlay();
  else if (command === "next") player.next();
  else player.previous();
}

/** Tells the main process what's playing (tray menu, taskbar buttons) and takes their play/pause, next and previous. */
export function DesktopIntegration() {
  const { track, remote } = useDisplayedTrack();
  const remoteState = useRemoteState();
  const hasQueue = usePlayerStore(selectHasQueue);
  const playing = usePlayerStore((s) => s.isPlaying);
  const canPrevious = usePlayerStore(selectCanPrevious);
  const canNext = usePlayerStore(selectCanNext);
  const report = JSON.stringify(
    desktopPlayback({
      remoteName: remote?.name ?? null,
      remoteState,
      local: { hasQueue, playing, canPrevious, canNext },
      track: track ? { title: track.title, artist: artistNames(track) } : null,
    }),
  );

  useEffect(() => desktop().setPlayback(JSON.parse(report)), [report]);
  // The window's title (taskbar, Alt+Tab) names what's playing.
  const title = track && (remote ? remoteState?.playing : playing) ? `${track.title} · ${artistNames(track)}` : "Sonara";
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => desktop().onCommand(runCommand), []);

  // Ctrl+↑ and Ctrl+↓ turn the volume up and down (the player's other keys are in usePlayerShortcuts).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      changeVolume(event.key === "ArrowUp" ? 0.1 : -0.1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A notification when a new song starts (if this computer's setting is on and the window isn't in front).
  const notify = useAppPrefs((s) => s.notifyTrackChange);
  const trackId = track?.id ?? null;
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!notify || !track || !trackId || remote || !playing || shown.current === trackId) return;
    shown.current = trackId;
    desktop().notify(track.title, artistNames(track));
  }, [notify, track, trackId, remote, playing]);
  return null;
}

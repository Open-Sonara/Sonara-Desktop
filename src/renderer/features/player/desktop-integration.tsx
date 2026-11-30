import { useEffect, useRef } from "react";
import { sendRemoteCommand, useDisplayedTrack, useRemoteState } from "@/components/connect/use-remote";
import { desktop, type PlaybackCommand } from "@/desktop/api";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { changeVolume } from "@/features/player/actions";
import { toggleWindowFullScreen } from "@/features/player/full-screen";
import { isTypingTarget } from "@/lib/player/shortcuts";
import { desktopPlayback } from "@/lib/desktop/bridge";
import { artworkUrl } from "@/lib/library/track-mapping";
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

/** The cover as a small PNG (notifications can't show the server's WebP thumbnails); null without one. */
async function coverForNotification(src: string | null | undefined): Promise<string | null> {
  const url = artworkUrl(src, 128);
  if (!url) return null;
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    canvas.getContext("2d")?.drawImage(image, 0, 0, 128, 128);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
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

  // Ctrl+↑ and Ctrl+↓ turn the volume up and down (the player's other keys are in usePlayerShortcuts); F11 puts the
  // window in full screen and back.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F11" && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        toggleWindowFullScreen();
        return;
      }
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
    const { title } = track;
    const body = artistNames(track);
    void coverForNotification(track.artwork_url).then((icon) => desktop().notify(title, body, icon));
  }, [notify, track, trackId, remote, playing]);
  return null;
}

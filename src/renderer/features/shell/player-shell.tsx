import { ConnectBridge } from "@/components/connect/connect-bridge";
import { AudioEngine } from "@/components/player/audio-engine";
import { QueueFreshness } from "@/components/player/queue-freshness";
import { QueueSync } from "@/components/player/queue-sync";
import { LyricsPrefsSync } from "@/components/player/use-lyrics-prefs";
import { usePlayerShortcuts } from "@/components/player/use-player-shortcuts";
import { LibraryDialogs } from "@/features/library/library-dialogs";
import { LyricsPrefetch } from "@/features/lyrics/lyrics-view";
import { useDownloadsSync } from "@/features/offline/use-offline";
import { AutoplayContinuation, RadioContinuation } from "@/features/player/continuation";
import { DesktopIntegration } from "@/features/player/desktop-integration";
import { AutoVideo } from "@/features/video/open-video";
import { NowPlayingView } from "@/features/player/now-playing-view";
import { OfflinePlays } from "@/features/player/offline-plays";
import { PlayerBar } from "@/features/player/player-bar";
import { useUiStore } from "@/stores/ui-store";
import { Pages } from "./pages";
import { RightPanel } from "./right-panel";
import { Sidebar } from "./sidebar";
import { TitleBar } from "./title-bar";
import { useUndoShortcuts } from "@/features/undo/undo";
import { LyricsDialog } from "@/features/lyrics/lyrics-dialog";
import { DiscordPresenceReporter } from "@/features/player/discord-presence";
import { DownloadsInStep } from "@/features/offline/keep-in-step";

/**
 * The signed-in player: title bar, Your Library on the left, the page in the middle, the queue, lyrics or video on
 * the right, the player at the bottom. The audio engine, Sonara Connect and the queue's sync with the server run here.
 */
export function PlayerShell() {
  const rightOpen = useUiStore((s) => s.rightPanelOpen);
  useDownloadsSync();
  usePlayerShortcuts();
  useUndoShortcuts();

  return (
    <div className="flex h-full flex-col bg-app">
      <TitleBar />
      <div className="flex min-h-0 flex-1 gap-2 px-2">
        <div className="flex w-[clamp(240px,22vw,340px)] shrink-0 flex-col">
          <Sidebar />
        </div>
        <Pages />
        {rightOpen && <RightPanel />}
      </div>
      <PlayerBar />
      <NowPlayingView />
      <AudioEngine />
      <OfflinePlays />
      <ConnectBridge />
      <QueueSync />
      <QueueFreshness />
      <LyricsPrefsSync />
      <DesktopIntegration />
      <DiscordPresenceReporter />
      <DownloadsInStep />
      <LyricsPrefetch />
      <LibraryDialogs />
      <LyricsDialog />
      <RadioContinuation />
      <AutoplayContinuation />
      <AutoVideo />
    </div>
  );
}

import { Heart, ListMusic, Maximize2, MicVocal, Minimize2, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, SquarePlay, Volume1, Volume2, VolumeX } from "lucide-react";
import { sendRemoteCommand, toggleRemoteMute, useDisplayedTrack, useRemoteDevice, useRemoteState } from "@/components/connect/use-remote";
import { Artwork } from "@/components/artwork";
import { ArtistLinks } from "@/components/track-list";
import { IconButton } from "@/components/ui";
import { DevicesButton } from "@/features/connect/devices-button";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { SoundButton } from "@/features/sound/sound-button";
import { openCurrentVideo, useCurrentVideoLink } from "@/features/video/open-video";
import type { RepeatMode } from "@/lib/player/types";
import { cn } from "@/lib/utils";
import { LYRICS_PATH, toggleLyrics } from "@/features/lyrics/lyrics-place";
import { Link, splitPath, useLocation } from "@/router";
import { useTrackLiked } from "@/stores/likes-store";
import { selectCanNext, selectHasQueue, usePlayerStore } from "@/stores/player-store";
import { useUiStore } from "@/stores/ui-store";
import { useVideoStore } from "@/stores/video-store";
import { changeVolume, setLiked } from "./actions";
import { toggleNowPlaying } from "./full-screen";
import { SeekBar, ThinSlider } from "./seek-bar";

const REPEAT_ORDER: RepeatMode[] = ["off", "all", "one"];

function NowPlaying() {
  const { track, remote } = useDisplayedTrack();
  const liked = useTrackLiked(track?.id, track?.liked ?? false);
  const openFullScreen = useUiStore((s) => s.setFullScreenPlayerOpen);
  if (!track) {
    return (
      <div className="flex min-w-0 items-center gap-3">
        <div className="size-14 rounded-md bg-raised" />
        <p className="truncate text-[13px] text-muted">{remote ? `Nothing playing on ${remote.name}` : "Nothing playing"}</p>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-3">
      <button type="button" aria-label="Open Now Playing" onClick={() => openFullScreen(true)} className="shrink-0 rounded-md">
        <Artwork src={track.artwork_url} size={128} className="size-14" />
      </button>
      <div className="grid min-w-0">
        {track.album ? (
          <Link to={`/album/${track.album.id}`} className="truncate text-[14px] font-medium hover:underline" title={track.title}>
            {track.title}
          </Link>
        ) : (
          <span className="truncate text-[14px] font-medium">{track.title}</span>
        )}
        <ArtistLinks artists={track.artists} className="text-[12px] text-muted" />
        {remote && <span className="truncate text-[11px] font-medium text-brand">Playing on {remote.name}</span>}
      </div>
      <IconButton
        label={liked ? "Remove from Liked Songs" : "Save to Liked Songs"}
        aria-pressed={liked}
        active={liked}
        size="sm"
        onClick={() => void setLiked(track.id, !liked, track.title)}
      >
        <Heart className="size-4" fill={liked ? "currentColor" : "none"} aria-hidden />
      </IconButton>
    </div>
  );
}

function Transport() {
  const remote = useRemoteDevice();
  const remoteState = useRemoteState();
  const local = usePlayerStore();
  const localHasQueue = usePlayerStore(selectHasQueue);
  const localCanNext = usePlayerStore(selectCanNext);
  const hasQueue = remote ? Boolean(remoteState?.track_id) : localHasQueue;
  const canNext = remote ? hasQueue : localCanNext;
  const playing = remote ? Boolean(remoteState?.playing) : local.isPlaying;
  const shuffle = remote ? Boolean(remoteState?.shuffle) : local.shuffle;
  const repeat: RepeatMode = remote ? (remoteState?.repeat ?? "off") : local.repeat;
  const nextRepeat = REPEAT_ORDER[(REPEAT_ORDER.indexOf(repeat) + 1) % REPEAT_ORDER.length]!;
  const RepeatIcon = repeat === "one" ? Repeat1 : Repeat;
  const repeatLabel = { off: "Enable repeat", all: "Enable repeat one", one: "Disable repeat" }[repeat];

  return (
    <div className="flex items-center gap-2">
      <IconButton
        label={shuffle ? "Disable shuffle" : "Enable shuffle"}
        active={shuffle}
        aria-pressed={shuffle}
        size="sm"
        disabled={!hasQueue}
        onClick={() => (remote ? sendRemoteCommand("shuffle", !shuffle) : local.toggleShuffle())}
      >
        <Shuffle className="size-[18px]" aria-hidden />
        {shuffle && <span aria-hidden className="absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-brand" />}
      </IconButton>
      <IconButton label="Previous" size="sm" disabled={!hasQueue} onClick={() => (remote ? sendRemoteCommand("previous") : local.previous())}>
        <SkipBack className="size-5" fill="currentColor" aria-hidden />
      </IconButton>
      <IconButton
        label={playing ? "Pause" : "Play"}
        tooltip={playing ? "Pause (Space)" : "Play (Space)"}
        size="md"
        disabled={!hasQueue}
        onClick={() => (remote ? sendRemoteCommand("toggle") : local.togglePlay())}
        className="bg-fg text-app hover:scale-105 hover:bg-fg hover:text-app disabled:bg-fg/60"
      >
        {playing ? <Pause className="size-5" fill="currentColor" aria-hidden /> : <Play className="size-5 translate-x-px" fill="currentColor" aria-hidden />}
      </IconButton>
      <IconButton label="Next" size="sm" disabled={!canNext} onClick={() => (remote ? sendRemoteCommand("next") : local.next())}>
        <SkipForward className="size-5" fill="currentColor" aria-hidden />
      </IconButton>
      <IconButton
        label={repeatLabel}
        active={repeat !== "off"}
        size="sm"
        disabled={!hasQueue}
        onClick={() => (remote ? sendRemoteCommand("repeat", nextRepeat) : local.cycleRepeat())}
      >
        <RepeatIcon className="size-[18px]" aria-hidden />
        {repeat !== "off" && <span aria-hidden className="absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-brand" />}
      </IconButton>
    </div>
  );
}

function Volume() {
  const remote = useRemoteDevice();
  const remoteState = useRemoteState();
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const level = remote ? (remoteState?.volume ?? 1) : muted ? 0 : volume;
  const Icon = level === 0 ? VolumeX : level < 0.5 ? Volume1 : Volume2;
  return (
    <div
      className="flex w-[130px] items-center gap-1"
      onWheel={(e) => {
        if (e.deltaY !== 0) changeVolume(e.deltaY < 0 ? 0.05 : -0.05);
      }}
    >
      <IconButton label={level === 0 ? "Unmute" : "Mute"} size="sm" onClick={() => (remote ? toggleRemoteMute() : toggleMute())}>
        <Icon className="size-[18px]" aria-hidden />
      </IconButton>
      <ThinSlider
        value={level}
        max={1}
        label="Volume"
        valueText={`${Math.round(level * 100)}%`}
        onChange={(v) => (remote ? undefined : setVolume(v))}
        onCommit={(v) => (remote ? sendRemoteCommand("volume", Math.round(v * 1000) / 1000) : setVolume(v))}
      />
    </div>
  );
}

function Extras() {
  const { track } = useDisplayedTrack();
  const panelOpen = useUiStore((s) => s.rightPanelOpen);
  const tab = useUiStore((s) => s.rightPanelTab);
  const toggle = useUiStore((s) => s.toggleRightPanel);
  const onLyricsPage = splitPath(useLocation()).pathname === LYRICS_PATH;
  const fullScreen = useUiStore((s) => s.fullScreenPlayerOpen);
  const videoOpen = useVideoStore((s) => Boolean(s.active));
  const { link: videoLink } = useCurrentVideoLink();
  const musicVideos = useAppPrefs((s) => s.musicVideos);
  const lyricsOn = onLyricsPage || (panelOpen && tab === "lyrics");
  const queueOn = panelOpen && tab === "queue";
  return (
    <div className="flex items-center justify-end gap-0.5">
      <IconButton label="Lyrics" active={lyricsOn} aria-pressed={lyricsOn} size="sm" disabled={!track && !lyricsOn} onClick={toggleLyrics}>
        <MicVocal className="size-[18px]" aria-hidden />
      </IconButton>
      <IconButton label="Queue" active={queueOn} aria-pressed={queueOn} size="sm" onClick={() => toggle("queue")}>
        <ListMusic className="size-[18px]" aria-hidden />
      </IconButton>
      <SoundButton />
      <DevicesButton />
      {videoLink && musicVideos && (
        <IconButton label="Watch the video" active={videoOpen} size="sm" onClick={() => void openCurrentVideo()}>
          <SquarePlay className="size-[18px]" aria-hidden />
        </IconButton>
      )}
      <Volume />
      <IconButton
        label={fullScreen ? "Close the Now Playing view" : "Now Playing view"}
        tooltip={fullScreen ? "Close (Esc)" : "Now Playing view"}
        aria-pressed={fullScreen}
        size="sm"
        disabled={!track && !fullScreen}
        onClick={toggleNowPlaying}
      >
        {fullScreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
      </IconButton>
    </div>
  );
}

/** The bar at the bottom: what's playing, the controls and position, and the extras (lyrics, queue, devices…). */
export function PlayerBar({ className }: { className?: string }) {
  return (
    <footer className={cn("grid h-[84px] shrink-0 grid-cols-[minmax(180px,1fr)_minmax(300px,2fr)_minmax(180px,1fr)] items-center gap-4 px-3", className)} aria-label="Player">
      <NowPlaying />
      <div className="flex min-w-0 flex-col items-center gap-1">
        <Transport />
        <SeekBar />
      </div>
      <Extras />
    </footer>
  );
}

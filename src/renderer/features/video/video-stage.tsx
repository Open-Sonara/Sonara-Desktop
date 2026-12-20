import { ExternalLink, Music2 } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { openExternal } from "@/desktop/api";
import { videosApi } from "@/lib/api/endpoints";
import { watchCounter } from "@/lib/videos/plays";
import { closeVideo, videoEnded } from "@/lib/videos/switch";
import { embedStartUrl, streamUrlWithQuality, youtubeEmbedUrl } from "@/lib/videos/videos";
import { useConnectStore } from "@/stores/connect-store";
import { useVideoStore, type ActiveVideo } from "@/stores/video-store";

/** A video file from Sonara (or a downloaded copy) in the system's own video player controls. */
function FileVideo({ active, onTime }: { active: ActiveVideo; onTime: (t: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const playback = active.link.video.playback;
  // This computer as the server knows it when the video opens (a later change would load the video again).
  const src = useMemo(() => (playback.type === "file" ? streamUrlWithQuality(playback.stream_url, "original", useConnectStore.getState().deviceId) : ""), [playback]);
  // Counts as watched once, after the time the server asks for (older servers don't count videos).
  const plays = useMemo(() => watchCounter(active.link.video.counts_after_ms, () => void videosApi.played(active.link.video.id).catch(() => undefined)), [active]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = () => {
      if (active.startS > 0) el.currentTime = active.startS;
      void el.play().catch(() => undefined);
    };
    el.addEventListener("loadedmetadata", start, { once: true });
    return () => el.removeEventListener("loadedmetadata", start);
  }, [active]);
  return (
    <video
      ref={ref}
      src={src}
      controls
      autoPlay
      playsInline
      className="aspect-video w-full rounded-lg bg-black"
      onTimeUpdate={(e) => {
        onTime(e.currentTarget.currentTime);
        plays.onTime(e.currentTarget.currentTime, true);
      }}
      onEnded={() => videoEnded()}
      onError={() => {
        toast.error("This video couldn’t be played. The audio continues.");
        closeVideo(null, { resume: true });
      }}
    />
  );
}

/** YouTube (privacy-enhanced host), Vimeo or Dailymotion in their own players. */
function EmbeddedVideo({ active }: { active: ActiveVideo }) {
  const playback = active.link.video.playback;
  if (playback.type === "file") return null;
  const src =
    playback.type === "youtube"
      ? youtubeEmbedUrl(playback.embed_url, active.startS, window.location.origin)
      : embedStartUrl(playback, active.startS);
  if (!src) return <p className="text-sm text-muted">This video can’t be shown here.</p>;
  return (
    <iframe
      src={src}
      title={active.link.video.title}
      className="aspect-video w-full rounded-lg bg-black"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
    />
  );
}

/** The video that replaced the audio for now: the video, its title, and the way back to audio. */
export function VideoStage() {
  const active = useVideoStore((s) => s.active);
  const last = useRef<number | null>(null);
  if (!active) {
    return <p className="px-4 py-10 text-center text-sm text-muted">No video is playing. Use the video button in the player while a song with a video plays.</p>;
  }
  const video = active.link.video;
  const playback = video.playback;
  const pageUrl = playback.type !== "file" && "page_url" in playback ? (playback as { page_url?: string }).page_url : undefined;
  return (
    <div className="grid gap-3 p-4">
      {playback.type === "file" ? <FileVideo active={active} onTime={(t) => (last.current = t)} /> : <EmbeddedVideo active={active} />}
      <div className="min-w-0">
        <p className="truncate font-semibold" title={video.title}>
          {video.title}
        </p>
        <p className="truncate text-[13px] text-muted">{[video.artist, video.channel, video.official ? "Official" : null].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => closeVideo(last.current, { resume: true })}>
          <Music2 className="size-4" aria-hidden /> Back to audio
        </Button>
        {pageUrl && (
          <Button size="sm" variant="ghost" onClick={() => openExternal(pageUrl)}>
            <ExternalLink className="size-4" aria-hidden /> Open in browser
          </Button>
        )}
      </div>
    </div>
  );
}

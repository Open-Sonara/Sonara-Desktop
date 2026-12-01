import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { sendRemoteCommand, useDisplayedTrack, useRemotePosition, useRemoteState } from "@/components/connect/use-remote";
import { useLyricsClock, LyricLineText } from "@/components/player/lyric-line-text";
import { useLyricsPrefs } from "@/components/player/use-lyrics-prefs";
import { Button, Spinner } from "@/components/ui";
import { useCanChangeLyrics, useLyricsDialog } from "./lyrics-dialog";
import { tracksApi } from "@/lib/api/endpoints";
import { activeLineIndex, lyricsView, seekTimeForLine, LYRICS_SOURCE_LABELS } from "@/lib/player/lyrics";
import { cn } from "@/lib/utils";
import { usePlayerStore } from "@/stores/player-store";

export const lyricsKey = (trackId: string) => ["lyrics", trackId] as const;

/** A song's lyrics; when the server never looked them up, it's asked to now (in the same query). */
export function lyricsQuery(trackId: string) {
  return {
    queryKey: lyricsKey(trackId),
    queryFn: async () => {
      const lyrics = await tracksApi.lyrics(trackId);
      if (lyrics.status === "unknown" && lyrics.lookup === "available") return tracksApi.fetchLyrics(trackId);
      return lyrics;
    },
    // Lyrics can change elsewhere (on the website, another app): they’re checked again when the window comes back
    // to the front, and every minute while they’re shown (see LyricsView).
    staleTime: 30_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: "always" as const,
  };
}

/** The playing position in seconds: this computer's player, or the device it controls. */
function usePosition(remote: boolean): { seconds: number; playing: boolean } {
  const local = usePlayerStore((s) => s.currentTime);
  const localPlaying = usePlayerStore((s) => s.isPlaying);
  const remotePosition = useRemotePosition();
  const remoteState = useRemoteState();
  return remote ? { seconds: remotePosition, playing: Boolean(remoteState?.playing) } : { seconds: local, playing: localPlaying };
}

// Text sizes for the listener's "Text size" choice (Large is the default): in the side panel, in the middle and in
// Now Playing.
const LINE_SIZES = {
  panel: { s: "text-[1.05rem]", m: "text-[1.2rem]", l: "text-[1.35rem]", xl: "text-[1.6rem]" },
  page: { s: "text-[1.5rem]", m: "text-[1.75rem]", l: "text-[2rem]", xl: "text-[2.4rem]" },
  full: { s: "text-[1.9rem]", m: "text-[2.2rem]", l: "text-[2.6rem]", xl: "text-[3.1rem]" },
} as const;
const PLAIN_SIZES = {
  panel: { s: "text-base", m: "text-[1.05rem]", l: "text-lg", xl: "text-xl" },
  page: { s: "text-xl", m: "text-[1.35rem]", l: "text-2xl", xl: "text-[1.75rem]" },
  full: { s: "text-2xl", m: "text-[1.7rem]", l: "text-3xl", xl: "text-4xl" },
} as const;

/**
 * The playing song's lyrics: timed lines that follow the music (word by word where the lyrics have word timings),
 * select a line to jump there; plain lyrics as text. `size` picks the side panel's, the middle's or Now Playing's look.
 */
export function LyricsView({ size = "panel" }: { size?: "panel" | "page" | "full" }) {
  const { track, remote } = useDisplayedTrack();
  const trackId = track?.id ?? null;
  const { prefs } = useLyricsPrefs();
  const lyrics = useQuery({ ...lyricsQuery(trackId ?? ""), enabled: Boolean(trackId), refetchInterval: 60_000 });
  const view = lyricsView(lyrics.data, false);
  const { seconds, playing } = usePosition(Boolean(remote));
  const offset = lyrics.data?.offset_ms ?? 0;
  const lines = useMemo(() => lyrics.data?.lines ?? [], [lyrics.data]);
  const active = view === "synced" ? activeLineIndex(lines, seconds * 1000, offset) : -1;
  const container = useRef<HTMLDivElement>(null);
  const [manualUntil, setManualUntil] = useState(0);
  useLyricsClock(container, seconds, playing, offset, view === "synced" && prefs.word_highlight);

  // A new song starts at the top of its lyrics, not where the last song's lyrics were scrolled to.
  useEffect(() => {
    container.current?.scrollTo({ top: 0 });
    setManualUntil(0);
  }, [trackId, view]);

  // Keep the current line in the middle, unless the listener scrolled in the last few seconds. Only the lyrics scroll:
  // scrollIntoView would also move what holds them (the lyrics page, Now Playing), cutting off the song above them.
  useEffect(() => {
    if (active < 0 || Date.now() < manualUntil || !prefs.auto_scroll) return;
    const box = container.current;
    const el = box?.querySelector<HTMLElement>(`[data-line="${active}"]`);
    if (!box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - (box.clientHeight - el.offsetHeight) / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [active, manualUntil, prefs.auto_scroll]);

  const canChange = useCanChangeLyrics();
  const openLyrics = useLyricsDialog((s) => s.open);
  const seek = (seconds: number) => (remote ? sendRemoteCommand("seek", Math.round(seconds * 1000)) : usePlayerStore.getState().seek(seconds));

  if (!track) return <p className="px-4 py-10 text-center text-sm text-muted">Play a song to see its lyrics.</p>;
  if (view === "loading" || view === "looking") {
    return (
      <div className="grid place-items-center gap-3 py-16 text-sm text-muted">
        <Spinner label={view === "looking" ? "Looking for lyrics" : "Loading lyrics"} />
        {view === "looking" && <p>Looking for lyrics…</p>}
      </div>
    );
  }
  if (view !== "synced" && view !== "plain") {
    const message = {
      none: "No lyrics for this song yet.",
      instrumental: "This song is instrumental.",
      error: "Lyrics couldn’t be looked up right now.",
      disabled: "Looking up lyrics is turned off on this server.",
    }[view];
    return (
      <div className="grid justify-items-center gap-4 px-4 py-16 text-center text-sm text-muted">
        <p>{message}</p>
        {canChange && !remote && (
          <Button size="sm" onClick={() => openLyrics({ id: track.id, title: track.title })}>
            {view === "instrumental" ? "Add lyrics" : "Find lyrics"}
          </Button>
        )}
      </div>
    );
  }

  const big = size !== "panel";
  const centered = prefs.align === "center";
  const source = lyrics.data?.source ? LYRICS_SOURCE_LABELS[lyrics.data.source] : null;
  return (
    <div
      ref={container}
      data-selectable
      onWheel={() => setManualUntil(Date.now() + 4000)}
      className={cn("h-full overflow-y-auto", size === "full" ? "px-10 py-16" : size === "page" ? "px-6 pb-[40vh] pt-8" : "px-5 py-6")}
    >
      {view === "plain" ? (
        <p className={cn("whitespace-pre-line font-semibold leading-relaxed", PLAIN_SIZES[size][prefs.size], centered && "text-center")}>{lyrics.data?.plain}</p>
      ) : (
        <ol className={cn("grid font-bold tracking-tight", big ? "gap-5 leading-tight" : "gap-3 leading-snug", LINE_SIZES[size][prefs.size], centered && "justify-items-center text-center")}>
          {lines.map((line, i) => {
            const past = i < active;
            return (
              <li key={`${line.time_ms}-${i}`} data-line={i}>
                <button
                  type="button"
                  onClick={() => seek(seekTimeForLine(line, offset))}
                  aria-current={i === active ? "true" : undefined}
                  className={cn(
                    centered ? "text-center" : "text-left",
                    "transition-colors duration-200",
                    i === active ? "text-fg" : past && prefs.dim_past ? "text-fg/35 hover:text-fg/70" : "text-fg/55 hover:text-fg/80",
                  )}
                >
                  <LyricLineText line={line} nextMs={lines[i + 1]?.time_ms ?? null} active={i === active} prefs={prefs} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <div className={cn("mt-10 flex items-center gap-3 text-xs text-muted", centered && "justify-center")}>
        {source && <p>Lyrics: {source}</p>}
        {canChange && !remote && (
          <button type="button" onClick={() => openLyrics({ id: track.id, title: track.title })} className="rounded-sm font-semibold underline-offset-4 hover:text-fg hover:underline">
            Change lyrics
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Loads the playing song's lyrics as soon as it starts (including the server's lookup, the slow part), and the next
 * song's, so the lyrics are there when the panel opens. Mounted once in the player.
 */
export function LyricsPrefetch() {
  const queryClient = useQueryClient();
  const { track } = useDisplayedTrack();
  const nextId = usePlayerStore((s) => s.queue[s.index + 1]?.track.id ?? null);
  const currentId = track?.id ?? null;
  useEffect(() => {
    if (currentId) void queryClient.prefetchQuery(lyricsQuery(currentId));
  }, [currentId, queryClient]);
  useEffect(() => {
    if (!nextId) return;
    const timer = window.setTimeout(() => void queryClient.prefetchQuery(lyricsQuery(nextId)), 5000);
    return () => window.clearTimeout(timer);
  }, [nextId, queryClient]);
  return null;
}

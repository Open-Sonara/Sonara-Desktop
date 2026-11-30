import { ChevronDown } from "lucide-react";
import { useEffect } from "react";
import { useDisplayedTrack } from "@/components/connect/use-remote";
import { Artwork } from "@/components/artwork";
import { ArtistLinks } from "@/components/track-list";
import { IconButton } from "@/components/ui";
import { LyricsView } from "@/features/lyrics/lyrics-view";
import { artworkUrl } from "@/lib/library/track-mapping";
import { useUiStore } from "@/stores/ui-store";
import { PlayerBar } from "./player-bar";

/** Now Playing over the whole window: big artwork, the lyrics beside it, the player at the bottom. Esc closes it. */
export function NowPlayingView() {
  const open = useUiStore((s) => s.fullScreenPlayerOpen);
  const setOpen = useUiStore((s) => s.setFullScreenPlayerOpen);
  const { track, remote } = useDisplayedTrack();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  if (!open) return null;
  const backdrop = track?.artwork_url ? artworkUrl(track.artwork_url, 512) : null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Now Playing" className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-app">
      {backdrop && <img src={backdrop} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full scale-110 object-cover opacity-30 blur-3xl" />}
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/60 to-black" aria-hidden />
      <div className="app-drag relative flex h-12 shrink-0 items-center px-3">
        <IconButton label="Close Now Playing" tooltip="Close (Esc)" onClick={() => setOpen(false)} className="app-no-drag">
          <ChevronDown className="size-6" aria-hidden />
        </IconButton>
      </div>
      <div className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-10 px-12 pb-4">
        <div className="flex min-h-0 flex-col justify-center gap-6">
          <Artwork src={track?.artwork_url} size={512} className="size-[min(52vh,36vw)] shadow-2xl shadow-black/60" />
          {track && (
            <div className="min-w-0">
              <h2 className="truncate text-4xl font-bold tracking-tight">{track.title}</h2>
              <ArtistLinks artists={track.artists} className="mt-1 block text-lg text-muted" />
              {remote && <p className="mt-2 text-sm font-medium text-brand">Playing on {remote.name}</p>}
            </div>
          )}
        </div>
        <div className="min-h-0">
          <LyricsView size="full" />
        </div>
      </div>
      <PlayerBar className="relative" />
    </div>
  );
}

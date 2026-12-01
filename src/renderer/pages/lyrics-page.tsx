import { PanelRight } from "lucide-react";
import { useDisplayedTrack } from "@/components/connect/use-remote";
import { Artwork } from "@/components/artwork";
import { ArtistLinks } from "@/components/track-list";
import { IconButton } from "@/components/ui";
import { showLyricsInPanel } from "@/features/lyrics/lyrics-place";
import { LyricsView } from "@/features/lyrics/lyrics-view";
import { artworkUrl } from "@/lib/library/track-mapping";

/**
 * The lyrics in the middle, with Your Library and the side panel (the queue, say) still beside them: big lines over
 * the cover's colours, the song above them. The Lyrics button opens them here once they've been moved here.
 */
export function LyricsPage() {
  const { track, remote } = useDisplayedTrack();
  const backdrop = track?.artwork_url ? artworkUrl(track.artwork_url, 512) : null;
  return (
    // overflow-clip, not hidden: the blurred cover is bigger than the page, and a hidden overflow could still be scrolled.
    <section aria-label="Lyrics" className="relative flex h-full min-h-0 flex-col overflow-clip">
      {backdrop && <img src={backdrop} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full scale-125 object-cover opacity-25 blur-3xl" />}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/30 via-black/50 to-black/70" aria-hidden />
      <header className="relative flex shrink-0 items-center gap-4 px-6 pb-2 pt-5">
        {track && (
          <>
            <Artwork src={track.artwork_url} size={128} className="size-14 shadow-lg shadow-black/40" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold tracking-tight">{track.title}</h1>
              <ArtistLinks artists={track.artists} className="block truncate text-sm text-muted" />
              {remote && <p className="text-xs font-medium text-brand">Playing on {remote.name}</p>}
            </div>
          </>
        )}
        <IconButton label="Show lyrics in the side panel" tooltip="Show in the side panel" onClick={showLyricsInPanel} className="ml-auto">
          <PanelRight className="size-5" aria-hidden />
        </IconButton>
      </header>
      {/* Lines fade out under the song rather than stopping at a hard edge. */}
      <div className="relative min-h-0 flex-1 [mask-image:linear-gradient(to_bottom,transparent,black_2rem,black_calc(100%-2rem),transparent)]">
        <LyricsView size="page" />
      </div>
    </section>
  );
}

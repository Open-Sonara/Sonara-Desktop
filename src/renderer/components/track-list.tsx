import { Clock3, Heart, MoreHorizontal, Pause, Play } from "lucide-react";
import { Fragment, useRef, useState, type DragEvent, type ReactNode } from "react";
import type { ApiTrack } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { setLiked } from "@/features/player/actions";
import { Link } from "@/router";
import { selectCurrentEntry, usePlayerStore } from "@/stores/player-store";
import { useTrackLiked } from "@/stores/likes-store";
import { useAppPrefs } from "@/features/settings/app-prefs";
import { isTrackDrag, startTrackDrag } from "@/features/library/track-drag";
import { Artwork } from "./artwork";
import { TrackContextMenu, TrackDropdown, type MenuKit } from "./track-menu";

export function ArtistLinks({ artists, className }: { artists: { id: string; name: string }[]; className?: string }) {
  return (
    <span className={cn("truncate", className)}>
      {artists.map((a, i) => (
        <Fragment key={a.id}>
          {i > 0 && ", "}
          <Link to={`/artist/${a.id}`} className="hover:text-fg hover:underline">
            {a.name}
          </Link>
        </Fragment>
      ))}
    </span>
  );
}

function LikeButton({ track }: { track: ApiTrack }) {
  const liked = useTrackLiked(track.id, track.liked ?? false);
  return (
    <button
      type="button"
      aria-label={liked ? `Remove ${track.title} from Liked Songs` : `Save ${track.title} to Liked Songs`}
      aria-pressed={liked}
      onClick={() => void setLiked(track.id, !liked)}
      className={cn("grid size-8 place-items-center rounded-full", liked ? "text-brand" : "text-muted opacity-0 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100")}
    >
      <Heart className="size-4" fill={liked ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}

export interface TrackListProps {
  tracks: ApiTrack[];
  /** Plays the list from this row. */
  onPlay: (index: number) => void;
  showAlbum?: boolean;
  showArtwork?: boolean;
  /** Numbers instead of positions (an album shows track numbers). */
  numbering?: "index" | "track";
  /** Extra menu items for a row (e.g. "Remove from this playlist"). */
  rowMenu?: (track: ApiTrack, index: number, kit: MenuKit) => ReactNode;
  /** Rows can be dragged to a new place (a playlist you may reorder): the row at `from` goes before or after `to`. */
  onMove?: (from: number, to: number, place: "before" | "after") => void;
  label: string;
}

type Over = { index: number; place: "before" | "after" } | null;

/** Rows of tracks: double-click (or Enter, or the play button) plays from there; right-click opens the track menu. */
export function TrackList({ tracks, onPlay, showAlbum = true, showArtwork = true, numbering = "index", rowMenu, onMove, label }: TrackListProps) {
  const currentId = usePlayerStore((s) => selectCurrentEntry(s)?.track.id ?? null);
  const playing = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  const allowExplicit = useAppPrefs((s) => s.allowExplicit);
  // Every row can be dragged onto a playlist in Your Library; with onMove, also to another place in this list.
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<Over>(null);
  const placeFor = (event: DragEvent<HTMLElement>): "before" | "after" => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY - rect.top < rect.height / 2 ? "before" : "after";
  };
  const columns = showAlbum ? "grid-cols-[2.5rem_minmax(0,4fr)_minmax(0,3fr)_6rem]" : "grid-cols-[2.5rem_minmax(0,1fr)_6rem]";

  return (
    <div role="table" aria-label={label} className="text-sm">
      <div role="row" className={cn("grid items-center gap-4 border-b border-line px-4 pb-2 text-xs font-medium uppercase tracking-wider text-muted", columns)}>
        <span role="columnheader" className="text-right">
          #
        </span>
        <span role="columnheader">Title</span>
        {showAlbum && <span role="columnheader">Album</span>}
        <span role="columnheader" className="flex justify-end pr-10">
          <Clock3 className="size-4" aria-label="Duration" />
        </span>
      </div>
      <div className="mt-2">
        {tracks.map((track, index) => {
          const current = track.id === currentId;
          const number = numbering === "track" ? (track.track_number ?? index + 1) : index + 1;
          const dropHere = over?.index === index ? over.place : null;
          return (
            <TrackContextMenu key={`${track.id}-${index}`} track={track} extra={rowMenu ? (kit) => rowMenu(track, index, kit) : undefined}>
              <div
                role="row"
                tabIndex={0}
                aria-current={current ? "true" : undefined}
                onDoubleClick={() => (current ? togglePlay() : onPlay(index))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onPlay(index);
                }}
                draggable
                onDragStart={(e) => {
                  dragFrom.current = index;
                  startTrackDrag(e, [track]);
                }}
                onDragEnd={() => {
                  dragFrom.current = null;
                  setOver(null);
                }}
                onDragOver={(e) => {
                  if (!onMove || dragFrom.current === null || !isTrackDrag(e)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const place = placeFor(e);
                  if (over?.index !== index || over.place !== place) setOver({ index, place });
                }}
                onDragLeave={(e) => {
                  if (over?.index === index && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                }}
                onDrop={(e) => {
                  const from = dragFrom.current;
                  dragFrom.current = null;
                  setOver(null);
                  if (!onMove || from === null) return;
                  e.preventDefault();
                  const place = placeFor(e);
                  // Dropping a row next to itself leaves it where it is.
                  if (from === index || (place === "after" && from === index + 1) || (place === "before" && from === index - 1)) return;
                  onMove(from, index, place);
                }}
                title={!allowExplicit && track.explicit ? "Explicit content is off in Settings" : undefined}
                className={cn("group relative grid h-14 items-center gap-4 rounded-md px-4 [content-visibility:auto] hover:bg-hover focus-visible:bg-hover", !allowExplicit && track.explicit && "opacity-45", columns)}
              >
                {dropHere && <span aria-hidden className={cn("pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-brand", dropHere === "before" ? "top-0" : "bottom-0")} />}
                <div role="cell" className="relative flex justify-end text-muted tabular-nums">
                  <span className={cn("group-hover:invisible", current && "text-brand")}>{current && playing ? <EqualizerBars /> : number}</span>
                  <button
                    type="button"
                    aria-label={current && playing ? `Pause ${track.title}` : `Play ${track.title}`}
                    onClick={() => (current ? togglePlay() : onPlay(index))}
                    className="invisible absolute inset-y-0 right-0 grid place-items-center text-fg group-hover:visible focus-visible:visible"
                  >
                    {current && playing ? <Pause className="size-4" fill="currentColor" aria-hidden /> : <Play className="size-4" fill="currentColor" aria-hidden />}
                  </button>
                </div>
                <div role="cell" className="flex min-w-0 items-center gap-3">
                  {showArtwork && <Artwork src={track.artwork_url} size={64} className="size-10" />}
                  <div className="grid min-w-0">
                    <span className={cn("truncate text-[15px]", current ? "text-brand" : "text-fg")}>{track.title}</span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
                      {track.explicit && (
                        <span aria-label="Explicit" className="shrink-0 rounded-[3px] bg-muted/80 px-1 text-[10px] font-bold leading-4 text-panel">
                          E
                        </span>
                      )}
                      <ArtistLinks artists={track.artists} />
                    </span>
                  </div>
                </div>
                {showAlbum && (
                  <div role="cell" className="min-w-0 truncate text-[13px] text-muted">
                    {track.album && (
                      <Link to={`/album/${track.album.id}`} className="hover:text-fg hover:underline">
                        {track.album.title}
                      </Link>
                    )}
                  </div>
                )}
                <div role="cell" className="flex items-center justify-end gap-1 text-[13px] text-muted tabular-nums">
                  <LikeButton track={track} />
                  <span className="w-10 text-right">{formatDuration(track.duration_ms / 1000)}</span>
                  <TrackDropdown
                    track={track}
                    extra={rowMenu ? (kit) => rowMenu(track, index, kit) : undefined}
                    trigger={
                      <button
                        type="button"
                        aria-label={`More for ${track.title}`}
                        className="grid size-8 place-items-center rounded-full text-muted opacity-0 hover:text-fg group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                      >
                        <MoreHorizontal className="size-4" aria-hidden />
                      </button>
                    }
                  />
                </div>
              </div>
            </TrackContextMenu>
          );
        })}
      </div>
    </div>
  );
}

/** The little bars that show which row is playing. */
export function EqualizerBars() {
  return (
    <span aria-label="Playing" className="inline-flex h-3.5 items-end gap-[2px]">
      {[0, 1, 2].map((i) => (
        <span key={i} className="w-[3px] animate-[eq_0.9s_ease-in-out_infinite] rounded-sm bg-brand" style={{ animationDelay: `${i * 0.15}s`, height: "100%" }} />
      ))}
    </span>
  );
}

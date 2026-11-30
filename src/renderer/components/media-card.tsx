import { Play } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Link } from "@/router";
import { Artwork, CoverGrid } from "./artwork";

/** An album, playlist, mix or artist tile: cover, title, a second line, and a play button that appears on hover. */
export function MediaCard({
  to,
  title,
  subtitle,
  artwork,
  covers,
  round = false,
  onPlay,
  playLabel,
}: {
  to: string;
  title: string;
  subtitle?: ReactNode;
  artwork: string | null;
  covers?: string[];
  round?: boolean;
  onPlay?: () => void;
  playLabel?: string;
}) {
  return (
    <div className="group relative rounded-lg p-3 transition-colors hover:bg-hover">
      <div className="relative">
        {covers && covers.length >= 4 ? (
          <CoverGrid urls={covers} fallback={artwork} className="aspect-square w-full shadow-lg shadow-black/40" />
        ) : (
          <Artwork src={artwork ?? covers?.[0]} size={256} round={round} kind={round ? "person" : "music"} className="aspect-square w-full shadow-lg shadow-black/40" />
        )}
        {onPlay && (
          <button
            type="button"
            aria-label={playLabel ?? `Play ${title}`}
            onClick={(e) => {
              e.preventDefault();
              onPlay();
            }}
            className="absolute bottom-2 right-2 z-10 grid size-12 translate-y-2 place-items-center rounded-full bg-brand text-brand-fg opacity-0 shadow-xl shadow-black/50 transition-all hover:scale-105 hover:bg-brand-hover group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100"
          >
            <Play className="size-5 translate-x-px" fill="currentColor" aria-hidden />
          </button>
        )}
      </div>
      <Link to={to} className="mt-3 block truncate font-semibold after:absolute after:inset-0 after:content-['']" title={title}>
        {title}
      </Link>
      {subtitle && <div className={cn("mt-0.5 line-clamp-2 text-[13px] text-muted", round && "text-left")}>{subtitle}</div>}
    </div>
  );
}

/** A titled row of cards that wraps into as many columns as fit. */
export function Shelf({ title, subtitle, children, action }: { title: string; subtitle?: string | null; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mt-8 first:mt-2">
      <div className="mb-1 flex items-end justify-between gap-4 px-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">{children}</div>
    </section>
  );
}

import { Music, User } from "lucide-react";
import { useState } from "react";
import { artworkUrl, type ArtworkSize } from "@/lib/library/track-mapping";
import { cn } from "@/lib/utils";

/** Cover art from the server (a WebP of at least `size` pixels), or a quiet placeholder. */
export function Artwork({
  src,
  size = 128,
  className,
  round = false,
  kind = "music",
}: {
  src: string | null | undefined;
  size?: ArtworkSize;
  className?: string;
  round?: boolean;
  kind?: "music" | "person";
}) {
  const [failed, setFailed] = useState(false);
  const url = src && !failed ? artworkUrl(src, size) : null;
  const Icon = kind === "person" ? User : Music;
  return (
    <div className={cn("relative shrink-0 overflow-hidden bg-raised", round ? "rounded-full" : "rounded-md", className)}>
      {url ? (
        <img src={url} alt="" draggable={false} loading="lazy" decoding="async" onError={() => setFailed(true)} className="size-full object-cover" />
      ) : (
        <div className="grid size-full place-items-center text-muted/60">
          <Icon className="size-[38%]" aria-hidden />
        </div>
      )}
    </div>
  );
}

/** A 2×2 grid of covers (playlists), or one cover when there aren't four. */
export function CoverGrid({ urls, fallback, size = 256, className }: { urls: string[]; fallback: string | null; size?: ArtworkSize; className?: string }) {
  if (urls.length < 4) return <Artwork src={urls[0] ?? fallback} size={size} className={className} />;
  return (
    <div className={cn("grid shrink-0 grid-cols-2 overflow-hidden rounded-md bg-raised", className)}>
      {urls.slice(0, 4).map((url) => (
        <Artwork key={url} src={url} size={128} className="size-full rounded-none" />
      ))}
    </div>
  );
}

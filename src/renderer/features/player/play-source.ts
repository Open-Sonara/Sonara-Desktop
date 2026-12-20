import { sourceOfContext } from "@/lib/player/queue";
import type { PlaybackContext, PlaySource } from "@/lib/player/types";
import { splitPath } from "@/router";

/** Started from Your Library beside the page, whichever page that is. */
export const FROM_LIBRARY: PlaySource = { kind: "library" };

/**
 * What music is started from, for the person's statistics (the web player's rule, lib/library/play-source there): what
 * its list says by itself (a mix, a radio, a search, the history), else the page it's started on. Null on Home and
 * wherever it isn't clear: an unknown source stays unknown.
 */
export function playSource(context: PlaybackContext | null, location: string): PlaySource | null {
  const said = sourceOfContext(context);
  if (said) return said;
  const [page, id] = splitPath(location).pathname.split("/").filter(Boolean);
  switch (page) {
    case "search":
      return { kind: "search" };
    case "artist":
      return { kind: "artist_page" };
    case "mix":
      return id ? { kind: "mix", ref: decodeURIComponent(id).slice(0, 96) } : { kind: "mix" };
    case "playlist":
      return id ? { kind: "playlist", ref: id } : { kind: "playlist" };
    case "history":
      return { kind: "history" };
    case "album":
    case "library":
    case "liked":
    case "downloads":
      return FROM_LIBRARY;
    default:
      return null;
  }
}

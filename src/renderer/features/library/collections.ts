import { toast } from "sonner";
import { albumsApi, favoritesApi, playlistsApi, recommendationsApi, tracksApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { ApiTrack, LibraryEntry } from "@/lib/api/types";
import type { PlaySource } from "@/lib/player/types";
import { playTracks } from "@/features/player/actions";

/** The server returns at most 200 items a page; a collection is read page by page, up to this many tracks. */
const PAGE = 200;
const MAX_TRACKS = 2000;

async function allPages<T>(load: (cursor: string | null) => Promise<{ items: T[]; next_cursor: string | null }>): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const page = await load(cursor);
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor && items.length < MAX_TRACKS);
  return items;
}

export type CollectionKind = "liked" | "playlist" | "smart_playlist" | "album" | "artist" | "mix";

/** Every playable track of a collection, in its order. */
export async function collectionTracks(kind: CollectionKind | string, id: string | null): Promise<ApiTrack[]> {
  switch (kind) {
    case "liked":
      return (await allPages((cursor) => favoritesApi.tracks({ limit: PAGE, cursor }))).map((i) => i.track).filter((t): t is ApiTrack => Boolean(t));
    case "playlist":
    case "smart_playlist":
      return (await allPages((cursor) => playlistsApi.entries(id!, { limit: PAGE, cursor }))).map((i) => i.track).filter((t): t is ApiTrack => Boolean(t));
    case "album":
      return (await albumsApi.get(id!)).tracks;
    case "artist":
      return allPages((cursor) => tracksApi.list({ artist_id: id!, limit: PAGE, cursor }));
    case "mix":
      return (await recommendationsApi.mix(id!, -new Date().getTimezoneOffset())).tracks;
    default:
      return [];
  }
}

/** Plays (or shuffles) a whole collection from a card or the library list (`source`: what it's started from, when that
 *  isn't the page). */
export async function playCollection(kind: CollectionKind | string, id: string | null, title: string, { shuffle = false, source }: { shuffle?: boolean; source?: PlaySource } = {}): Promise<void> {
  try {
    const tracks = await collectionTracks(kind, id);
    if (tracks.length === 0) {
      toast.info(`“${title}” has nothing to play.`);
      return;
    }
    const type = kind === "smart_playlist" ? "playlist" : kind;
    playTracks(tracks, 0, { type, id }, { shuffle, source });
  } catch (error) {
    toast.error(errorMessage(error, `Couldn’t play “${title}”.`));
  }
}

/** Where a library entry opens in the player, or null for kinds the player doesn't show (folders, pages…). */
export function entryRoute(entry: Pick<LibraryEntry, "kind" | "id">): string | null {
  switch (entry.kind) {
    case "liked":
      return "/liked";
    case "playlist":
    case "smart_playlist":
      return entry.id ? `/playlist/${entry.id}` : null;
    case "album":
      return entry.id ? `/album/${entry.id}` : null;
    case "artist":
      return entry.id ? `/artist/${entry.id}` : null;
    default:
      return null;
  }
}

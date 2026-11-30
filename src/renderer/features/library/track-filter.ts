import type { ApiTrack } from "@/lib/api/types";

const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Whether a song matches what was typed: every word in its title, artists or album (accents and case ignored). */
export function matchesFilter(track: Pick<ApiTrack, "title" | "artists" | "album">, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold([track.title, ...track.artists.map((a) => a.name), track.album?.title ?? ""].join(" "));
  return words.every((word) => haystack.includes(word));
}

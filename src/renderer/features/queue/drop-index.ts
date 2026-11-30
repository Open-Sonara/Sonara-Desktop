export type DropPlace = "before" | "after";

/** Where a song dragged from `from` lands when dropped before or after the song at `target` (indexes in the list). */
export function dropIndex(from: number, target: number, place: DropPlace): number {
  if (place === "before") return from < target ? target - 1 : target;
  return from < target ? target : target + 1;
}

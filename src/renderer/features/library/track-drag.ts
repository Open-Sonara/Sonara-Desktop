import type { DragEvent } from "react";
import type { ApiTrack } from "@/lib/api/types";

/** Songs dragged out of a list: dropped on a playlist (or Liked Songs) in Your Library, or elsewhere in a playlist. */
export const TRACKS_MIME = "application/x-sonara-tracks";

/** Starts dragging songs, with a small label under the pointer instead of a picture of the whole row. */
export function startTrackDrag(event: DragEvent, tracks: Pick<ApiTrack, "id" | "title">[]): void {
  event.dataTransfer.effectAllowed = "copyMove";
  event.dataTransfer.setData(TRACKS_MIME, JSON.stringify(tracks.map((t) => t.id)));
  event.dataTransfer.setData("text/plain", tracks.map((t) => t.title).join(", "));
  const label = document.createElement("div");
  label.textContent = tracks.length === 1 ? tracks[0]!.title : `${tracks.length} songs`;
  label.className = "fixed -left-[9999px] top-0 max-w-72 truncate rounded-md bg-raised px-3 py-2 text-sm font-semibold text-fg shadow-menu";
  document.body.appendChild(label);
  event.dataTransfer.setDragImage(label, 16, 16);
  window.setTimeout(() => label.remove(), 0);
}

/** Whether a drag carries songs (their ids can only be read on drop). */
export function isTrackDrag(event: DragEvent): boolean {
  return event.dataTransfer.types.includes(TRACKS_MIME);
}

export function droppedTrackIds(event: DragEvent): string[] {
  try {
    const ids: unknown = JSON.parse(event.dataTransfer.getData(TRACKS_MIME));
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

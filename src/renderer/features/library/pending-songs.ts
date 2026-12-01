import type { Download, DownloadState, PlaylistEntry, SubscriptionEntry } from "@/lib/api/types";

/** Where a song that isn't playable yet stands, for a greyed-out row. */
export interface PendingStatus {
  label: string;
  tone: "working" | "waiting" | "failed" | "missing";
}

/** A row for a song the playlist has (or will have) but can't play yet. */
export interface PendingSong {
  key: string;
  /** Shown before the playable song at this index of the list (the list's length: at the end). */
  before: number;
  title: string;
  artist: string;
  status: PendingStatus;
  /** The playlist entry, for slots that can be removed (downloads not yet in the playlist have none). */
  entryId?: string;
}

/** Downloads still on their way (they join the playlist when done). */
export const ACTIVE_DOWNLOADS: readonly DownloadState[] = ["queued", "awaiting_approval", "resolving", "downloading", "verifying", "importing"];

export function downloadStatus(download: Pick<Download, "state" | "progress">): PendingStatus {
  switch (download.state) {
    case "queued":
      return { label: "Waiting to download", tone: "waiting" };
    case "awaiting_approval":
      return { label: "Waiting for approval", tone: "waiting" };
    case "resolving":
      return { label: "Finding the song", tone: "working" };
    case "downloading":
      return { label: download.progress ? `Downloading ${Math.round(download.progress * 100)}%` : "Downloading", tone: "working" };
    case "verifying":
      return { label: "Checking the download", tone: "working" };
    case "importing":
      return { label: "Adding to your library", tone: "working" };
    case "failed":
      return { label: "Couldn’t be downloaded", tone: "failed" };
    default:
      return { label: "Not in your library", tone: "missing" };
  }
}

/** A subscription's view of one of its playlist's empty slots. */
export function slotStatus(entry: Pick<SubscriptionEntry, "status"> | undefined): PendingStatus {
  switch (entry?.status) {
    case "acquiring":
      return { label: "Downloading", tone: "working" };
    case "awaiting_approval":
      return { label: "Waiting for approval", tone: "waiting" };
    case "pending":
      return { label: "Waiting to download", tone: "waiting" };
    case "failed":
      return { label: "Couldn’t be downloaded", tone: "failed" };
    default:
      return { label: "Not in your library", tone: "missing" };
  }
}

/** Whether a status means the playlist will change on its own soon (worth checking often). */
export function isUnderway(status: PendingStatus): boolean {
  return status.tone === "working" || status.tone === "waiting";
}

const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * The playlist's songs that aren't in the library, in place: each before the next playable song. A subscription's
 * entries (matched by title and artists) say whether they're downloading; downloads into the playlist go last.
 */
export function pendingSongs(entries: readonly PlaylistEntry[], subscriptionEntries: readonly SubscriptionEntry[], downloads: readonly Download[]): PendingSong[] {
  const byTitle = new Map<string, SubscriptionEntry[]>();
  for (const s of subscriptionEntries) {
    if (s.status === "matched" || s.status === "removed") continue;
    const key = fold(s.title);
    byTitle.set(key, [...(byTitle.get(key) ?? []), s]);
  }
  const songs: PendingSong[] = [];
  let playable = 0;
  for (const entry of entries) {
    if (entry.track) {
      playable += 1;
      continue;
    }
    const title = entry.external?.title ?? entry.unavailable_title ?? "Unknown song";
    const artist = entry.external?.artists.join(", ") || entry.unavailable_artist || "Unknown artist";
    const candidates = byTitle.get(fold(title)) ?? [];
    const match = candidates.find((s) => fold(s.artists.join(" ")) === fold(artist)) ?? candidates[0];
    songs.push({ key: entry.id, before: playable, title, artist, status: slotStatus(match), entryId: entry.id });
  }
  for (const download of downloads) {
    songs.push({
      key: `download:${download.id}`,
      before: playable,
      title: download.title ?? "A song",
      artist: download.artist ?? download.uploader ?? "",
      status: downloadStatus(download),
    });
  }
  return songs;
}

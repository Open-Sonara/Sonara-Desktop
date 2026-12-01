import type { QueryClient } from "@tanstack/react-query";
import { playlistsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import type { PlaylistEntry } from "@/lib/api/types";
import { toast } from "sonner";
import { change, recordChange } from "./undo";

/** Consecutive picked entries, in the playlist's order, each with the kept entry just before them (null: the top). */
export function runsAfter(order: string[], picked: ReadonlySet<string>): { ids: string[]; after: string | null }[] {
  const runs: { ids: string[]; after: string | null }[] = [];
  let kept: string | null = null;
  let current: { ids: string[]; after: string | null } | null = null;
  for (const id of order) {
    if (picked.has(id)) {
      if (!current) runs.push((current = { ids: [], after: kept }));
      current.ids.push(id);
    } else {
      kept = id;
      current = null;
    }
  }
  return runs;
}

/** Consecutive picked entries, in the playlist's order, each with the kept entry just after them (null: the end). */
export function runsBefore(order: string[], picked: ReadonlySet<string>): { ids: string[]; before: string | null }[] {
  return runsAfter([...order].reverse(), picked)
    .map((run) => ({ ids: run.ids.reverse(), before: run.after }))
    .reverse();
}

async function allEntries(playlistId: string): Promise<PlaylistEntry[]> {
  const entries: PlaylistEntry[] = [];
  let cursor: string | null = null;
  do {
    const page = await playlistsApi.entries(playlistId, { limit: 200, cursor: cursor ?? undefined });
    entries.push(...page.items);
    cursor = (page as { next_cursor?: string | null }).next_cursor ?? null;
  } while (cursor);
  return entries;
}

function refresh(queryClient: QueryClient | undefined, playlistId: string): void {
  if (!queryClient) return;
  void queryClient.invalidateQueries({ queryKey: queryKeys.playlist(playlistId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.playlists });
  void queryClient.invalidateQueries({ queryKey: ["workspace"] });
}

const songs = (count: number, title?: string) => (count === 1 && title ? `“${title}”` : `${count} songs`);

/**
 * Adds songs to a playlist as a change Ctrl+Z (or the toast's Undo) takes back: exactly the entries added. Nothing is
 * recorded when they were all in it already ("Already in …").
 */
export async function addSongs(queryClient: QueryClient | undefined, playlist: { id: string; name: string }, trackIds: string[]): Promise<void> {
  let added: string[] = [];
  const addNow = async () => {
    const result = await playlistsApi.addTracks(playlist.id, { track_ids: trackIds });
    added = result.entry_ids ?? [];
    refresh(queryClient, playlist.id);
    return result;
  };
  await change(
    `Added ${songs(trackIds.length)} to ${playlist.name}`,
    async () => {
      const result = await addNow();
      const count = result.added ?? added.length;
      if (count === 0 || added.length === 0) {
        toast.success(count === 0 ? `Already in ${playlist.name}` : `Added to ${playlist.name}`);
        return null;
      }
      return `Added ${songs(count)} to ${playlist.name}`;
    },
    async () => {
      await playlistsApi.removeEntries(playlist.id, added);
      refresh(queryClient, playlist.id);
    },
    async () => {
      await addNow();
    },
    { notify: true },
  );
}

/**
 * Removes songs from a playlist (`order`: its entries before, as far as loaded); undo puts them back where they were,
 * after the songs that came before them.
 */
export async function removeSongs(queryClient: QueryClient | undefined, playlist: { id: string; name: string }, order: PlaylistEntry[], removed: PlaylistEntry[]): Promise<void> {
  const trackOf = new Map(order.map((e) => [e.id, e.track?.id ?? null]));
  const runs = runsAfter(
    order.map((e) => e.id),
    new Set(removed.map((e) => e.id)),
  ).map((run) => ({ after: run.after, trackIds: run.ids.map((id) => trackOf.get(id)).filter((t): t is string => Boolean(t)) }));
  let restored: string[] = [];
  await change(
    `Removed ${songs(removed.length, removed[0]?.track?.title)} from ${playlist.name}`,
    async () => {
      await playlistsApi.removeEntries(
        playlist.id,
        removed.map((e) => e.id),
      );
      refresh(queryClient, playlist.id);
    },
    async () => {
      // Where each group goes back: before the song now following the one that preceded it (the top, or the end
      // when that song is gone too).
      const entries = await allEntries(playlist.id);
      const plan = runs.map((run) => {
        if (run.after === null) return { run, before: entries[0]?.id ?? null };
        const at = entries.findIndex((e) => e.id === run.after);
        return { run, before: at >= 0 ? (entries[at + 1]?.id ?? null) : null };
      });
      restored = [];
      for (const { run, before } of plan) {
        const result = await playlistsApi.addTracks(playlist.id, { track_ids: run.trackIds, ...(before ? { before_entry_id: before } : {}) });
        restored.push(...(result.entry_ids ?? []));
      }
      refresh(queryClient, playlist.id);
    },
    async () => {
      await playlistsApi.removeEntries(playlist.id, restored);
      refresh(queryClient, playlist.id);
    },
    { notify: true },
  );
}

/** Moves songs to a new place (`order`: every entry before); undo moves them back. */
export async function moveSongs(
  queryClient: QueryClient | undefined,
  playlist: { id: string; name: string; version: number },
  order: string[],
  moved: string[],
  target: { before_entry_id?: string; after_entry_id?: string },
): Promise<void> {
  const runs = runsBefore(order, new Set(moved));
  await change(
    `Moved ${songs(moved.length)} in ${playlist.name}`,
    async () => {
      const saved = await playlistsApi.reorder(playlist.id, { entry_ids: moved, ...target, expected_version: playlist.version });
      queryClient?.setQueryData(queryKeys.playlist(playlist.id), saved);
    },
    async () => {
      for (const run of runs) await playlistsApi.reorder(playlist.id, { entry_ids: run.ids, ...(run.before ? { before_entry_id: run.before } : {}) });
      refresh(queryClient, playlist.id);
    },
    async () => {
      await playlistsApi.reorder(playlist.id, { entry_ids: moved, ...target });
      refresh(queryClient, playlist.id);
    },
  );
}

/** A playlist's name or description changed: undo puts the old ones back. */
export function recordDetails(queryClient: QueryClient | undefined, id: string, before: { name: string; description: string }, after: { name: string; description: string }): void {
  if (before.name === after.name && before.description === after.description) return;
  const apply = (details: { name: string; description: string }) => async () => {
    await playlistsApi.update(id, details);
    refresh(queryClient, id);
  };
  recordChange(before.name === after.name ? `Changed the description of ${after.name}` : `Renamed ${before.name} to ${after.name}`, apply(before), apply(after));
}

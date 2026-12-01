import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { create } from "zustand";
import { foldersApi, playlistsApi, workspaceApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { LibraryEntry, LibraryMove } from "@/lib/api/types";
import { navigate } from "@/router";
import { change } from "@/features/undo/undo";

/** Everything that shows Your Library (the sidebar, the library page, Home's recent tiles) refreshes after a change. */
export async function refreshLibrary(queryClient: QueryClient): Promise<void> {
  await Promise.all([queryClient.invalidateQueries({ queryKey: ["workspace"] }), queryClient.invalidateQueries({ queryKey: queryKeys.playlists })]);
}

async function attempt<T>(run: () => Promise<T>, failure: string, queryClient: QueryClient): Promise<T | null> {
  try {
    const result = await run();
    await refreshLibrary(queryClient);
    return result;
  } catch (error) {
    toast.error(errorMessage(error, failure));
    return null;
  }
}

export async function createPlaylist(queryClient: QueryClient, name: string, options: { folderId?: string | null; trackIds?: string[] } = {}): Promise<void> {
  const playlist = await attempt(
    () => playlistsApi.create({ name, folder_id: options.folderId ?? null, track_ids: options.trackIds?.length ? options.trackIds : undefined }),
    "Couldn’t create the playlist.",
    queryClient,
  );
  if (!playlist) return;
  toast.success(options.trackIds?.length ? `Added to ${playlist.name}` : `Created ${playlist.name}`);
  if (!options.trackIds?.length) navigate(`/playlist/${playlist.id}`);
}

export async function createFolder(queryClient: QueryClient, name: string, parentId: string | null = null): Promise<void> {
  const folder = await attempt(() => foldersApi.create({ name, parent_id: parentId }), "Couldn’t create the folder.", queryClient);
  if (folder) toast.success(`Created ${folder.name}`);
}

export async function renameEntry(queryClient: QueryClient, entry: LibraryEntry, name: string): Promise<void> {
  const done = await attempt<unknown>(
    () => (entry.kind === "folder" ? foldersApi.rename(entry.id!, name) : playlistsApi.update(entry.id!, { name })),
    "Couldn’t rename it.",
    queryClient,
  );
  if (done) {
    await queryClient.invalidateQueries({ queryKey: queryKeys.playlist(entry.id ?? "") });
    toast.success(`Renamed to ${name}`);
  }
}

/** Deletes your own playlist or folder (the music itself stays), or removes a divider. */
export async function deleteEntry(queryClient: QueryClient, entry: LibraryEntry): Promise<void> {
  const done = await attempt(
    () =>
      entry.kind === "folder"
        ? foldersApi.remove(entry.id!)
        : entry.kind === "divider"
          ? workspaceApi.removeItem(entry.key)
          : playlistsApi.remove(entry.id!),
    "Couldn’t delete it.",
    queryClient,
  );
  if (done !== null && entry.kind !== "divider") toast.success(`Deleted ${entry.title}`);
}

/** Unsaves an album, artist or shared playlist (nothing is deleted from the server's library). */
/** Removes an entry from Your Library; the toast’s Undo (or Ctrl+Z) adds it back (a divider isn’t undone). */
export async function removeFromLibrary(queryClient: QueryClient, entry: LibraryEntry): Promise<void> {
  if (entry.kind === "divider") {
    const done = await attempt(() => workspaceApi.removeItem(entry.key), "Couldn’t remove it from Your Library.", queryClient);
    if (done !== null) toast.success("Divider removed");
    return;
  }
  const remove = async () => {
    await workspaceApi.removeItem(entry.key);
    await refreshLibrary(queryClient);
  };
  try {
    await change(
      `Removed ${entry.title} from Your Library`,
      remove,
      async () => {
        await workspaceApi.addItem(entry.key);
        await refreshLibrary(queryClient);
      },
      remove,
      { notify: true },
    );
  } catch (error) {
    toast.error(errorMessage(error, "Couldn’t remove it from Your Library."));
  }
}

export async function addToLibrary(queryClient: QueryClient, key: string, title: string): Promise<void> {
  const done = await attempt(() => workspaceApi.addItem(key), "Couldn’t add it to Your Library.", queryClient);
  if (done !== null) toast.success(`Added ${title} to Your Library`);
}

export async function setPinned(queryClient: QueryClient, entry: LibraryEntry, pinned: boolean): Promise<void> {
  await attempt(() => (pinned ? workspaceApi.pin(entry.key) : workspaceApi.unpin(entry.key)), pinned ? "Couldn’t pin it." : "Couldn’t unpin it.", queryClient);
}

export async function addDivider(queryClient: QueryClient, place: { before?: string; after?: string } = {}): Promise<void> {
  await attempt(() => workspaceApi.addDivider(place), "Couldn’t add a divider.", queryClient);
}

export async function moveEntry(queryClient: QueryClient, move: LibraryMove): Promise<void> {
  await attempt(() => workspaceApi.move(move), "Couldn’t move it.", queryClient);
}

/** The dialogs Your Library opens: a name for a new or renamed playlist or folder, or confirming a delete. */
export type LibraryDialog =
  | { kind: "create-playlist"; folderId?: string | null; trackIds?: string[]; name?: string }
  | { kind: "create-folder"; parentId?: string | null }
  | { kind: "rename"; entry: LibraryEntry }
  | { kind: "delete"; entry: LibraryEntry };

export const useLibraryDialog = create<{ dialog: LibraryDialog | null; open: (dialog: LibraryDialog) => void; close: () => void }>()((set) => ({
  dialog: null,
  open: (dialog) => set({ dialog }),
  close: () => set({ dialog: null }),
}));

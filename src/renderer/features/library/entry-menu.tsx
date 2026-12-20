import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { ContextMenu, DropdownMenu } from "radix-ui";
import { Fragment, type ReactNode } from "react";
import { toast } from "sonner";
import { menuContent, menuItem, menuSeparator, type MenuKit } from "@/components/track-menu";
import { errorMessage } from "@/lib/api/errors";
import type { LibraryEntry, User } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { downloadKey, removeDownload, saveForOffline, useDownloads } from "@/features/offline/use-offline";
import { FROM_LIBRARY } from "@/features/player/play-source";
import { CollectionPlaylistSub, CollectionQueueItems, collectionFromEntry } from "./collection-menu";
import { collectionTracks, entryRoute, playCollection } from "./collections";
import { addDivider, moveEntry, removeFromLibrary, setPinned, useLibraryDialog } from "./library-actions";

const DOWNLOADABLE = new Set(["album", "playlist", "smart_playlist", "liked"]);

function offlineKind(entry: LibraryEntry): "album" | "playlist" | "liked" | null {
  if (!DOWNLOADABLE.has(entry.kind)) return null;
  return entry.kind === "liked" ? "liked" : entry.kind === "album" ? "album" : "playlist";
}

async function download(entry: LibraryEntry, user: User): Promise<void> {
  const kind = offlineKind(entry);
  if (!kind) return;
  try {
    const tracks = await collectionTracks(entry.kind, entry.id);
    saveForOffline({ kind, id: kind === "liked" ? null : entry.id, name: entry.title, artworkUrl: entry.artwork_url ?? entry.cover_urls[0] ?? null, tracks }, user);
  } catch (error) {
    toast.error(errorMessage(error, `Couldn’t download “${entry.title}”.`));
  }
}

/**
 * What can be done with an entry in Your Library, from the server's `actions` (already limited to what you may do):
 * play, download, pin, rename, move into a folder, a divider below it, remove or delete.
 */
export function EntryMenuItems({ kit, entry, folders, topLevel }: { kit: MenuKit; entry: LibraryEntry; folders: LibraryEntry[]; topLevel: boolean }) {
  const queryClient = useQueryClient();
  const { user, features } = useAuth();
  const open = useLibraryDialog((s) => s.open);
  const kind = offlineKind(entry);
  const key = kind ? downloadKey(kind, kind === "liked" ? null : entry.id) : null;
  const downloaded = useDownloads((s) => Boolean(key && s.state?.collections.some((c) => c.key === key)));
  const can = (action: string) => entry.actions.includes(action);
  const route = entryRoute(entry);
  const items: ReactNode[] = [];

  if (entry.kind === "divider") {
    return (
      <kit.Item className={menuItem} onSelect={() => void removeFromLibrary(queryClient, entry)}>
        Remove divider
      </kit.Item>
    );
  }

  if (route && can("play")) {
    items.push(
      <kit.Item key="play" className={menuItem} onSelect={() => void playCollection(entry.kind, entry.id, entry.title, { source: FROM_LIBRARY })}>
        Play
      </kit.Item>,
    );
  }
  if (route && can("shuffle")) {
    items.push(
      <kit.Item key="shuffle" className={menuItem} onSelect={() => void playCollection(entry.kind, entry.id, entry.title, { shuffle: true, source: FROM_LIBRARY })}>
        Shuffle play
      </kit.Item>,
    );
  }
  const collection = route && can("play") ? collectionFromEntry(entry) : null;
  if (collection) {
    items.push(<CollectionQueueItems key="queue" kit={kit} collection={collection} />, <CollectionPlaylistSub key="add" kit={kit} collection={collection} />);
  }
  if (kind && user && features?.offline_downloads !== false) {
    items.push(
      <kit.Item key="download" className={menuItem} onSelect={() => (downloaded && key ? void removeDownload(key, entry.title) : void download(entry, user))}>
        {downloaded ? "Remove download" : "Download"}
      </kit.Item>,
    );
  }
  if (entry.kind === "folder") {
    items.push(
      <kit.Item key="new-playlist" className={menuItem} onSelect={() => open({ kind: "create-playlist", folderId: entry.id })}>
        Create playlist here
      </kit.Item>,
    );
  }

  const organize: ReactNode[] = [];
  if (can("pin")) {
    organize.push(
      <kit.Item key="pin" className={menuItem} onSelect={() => void setPinned(queryClient, entry, true)}>
        Pin to the top
      </kit.Item>,
    );
  }
  if (can("unpin")) {
    organize.push(
      <kit.Item key="unpin" className={menuItem} onSelect={() => void setPinned(queryClient, entry, false)}>
        Unpin
      </kit.Item>,
    );
  }
  if (can("rename")) {
    organize.push(
      <kit.Item key="rename" className={menuItem} onSelect={() => open({ kind: "rename", entry })}>
        Rename
      </kit.Item>,
    );
  }
  if (can("move") && (entry.kind === "playlist" || entry.kind === "smart_playlist" || entry.kind === "folder")) {
    const targets = folders.filter((f) => f.id !== entry.id);
    organize.push(
      <kit.Sub key="move">
        <kit.SubTrigger className={menuItem}>
          Move to folder
          <ChevronRight className="ml-auto size-4 text-muted" aria-hidden />
        </kit.SubTrigger>
        <kit.Portal>
          <kit.SubContent className={`${menuContent} max-h-[60vh] overflow-y-auto`} sideOffset={4}>
            {entry.folder_id && (
              <kit.Item className={menuItem} onSelect={() => void moveEntry(queryClient, { key: entry.key, folder_id: null })}>
                Top of Your Library
              </kit.Item>
            )}
            {targets.map((f) => (
              <kit.Item key={f.key} className={menuItem} disabled={f.id === entry.folder_id} onSelect={() => void moveEntry(queryClient, { key: entry.key, folder_id: f.id })}>
                <span className="truncate">{f.title}</span>
              </kit.Item>
            ))}
            <kit.Item className={menuItem} onSelect={() => open({ kind: "create-folder", parentId: null })}>
              New folder…
            </kit.Item>
          </kit.SubContent>
        </kit.Portal>
      </kit.Sub>,
    );
  }
  if (topLevel && !entry.pinned) {
    organize.push(
      <kit.Item key="divider" className={menuItem} onSelect={() => void addDivider(queryClient, { after: entry.key })}>
        Add divider below
      </kit.Item>,
    );
  }

  const remove: ReactNode[] = [];
  if (can("remove")) {
    remove.push(
      <kit.Item key="remove" className={menuItem} onSelect={() => void removeFromLibrary(queryClient, entry)}>
        Remove from Your Library
      </kit.Item>,
    );
  }
  if (can("delete")) {
    remove.push(
      <kit.Item key="delete" className={`${menuItem} text-danger`} onSelect={() => open({ kind: "delete", entry })}>
        Delete
      </kit.Item>,
    );
  }

  const groups = [items, organize, remove].filter((g) => g.length > 0);
  return (
    <>
      {groups.map((group, i) => (
        <Fragment key={i}>
          {i > 0 && <kit.Separator className={menuSeparator} />}
          {group}
        </Fragment>
      ))}
    </>
  );
}

/** Right-click on a Your Library entry (a row, a card). */
export function EntryContextMenu({ entry, folders, topLevel, children }: { entry: LibraryEntry; folders: LibraryEntry[]; topLevel: boolean; children: ReactNode }) {
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} collisionPadding={8}>
          <EntryMenuItems kit={ContextMenu} entry={entry} folders={folders} topLevel={topLevel} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** The same menu behind a "…" button. */
export function EntryDropdown({ entry, folders, topLevel, trigger }: { entry: LibraryEntry; folders: LibraryEntry[]; topLevel: boolean; trigger: ReactNode }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={menuContent} align="end" collisionPadding={8}>
          <EntryMenuItems kit={DropdownMenu} entry={entry} folders={folders} topLevel={topLevel} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

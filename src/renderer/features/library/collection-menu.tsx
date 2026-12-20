import { useQueryClient } from "@tanstack/react-query";
import { ContextMenu, DropdownMenu } from "radix-ui";
import { Fragment, type ReactNode } from "react";
import { toast } from "sonner";
import { AddToPlaylistSub, menuContent, menuItem, menuSeparator, type MenuKit } from "@/components/track-menu";
import { addToQueue, playNext, startRadio } from "@/features/player/actions";
import { downloadKey, removeDownload, saveForOffline, useDownloads } from "@/features/offline/use-offline";
import { favoritesApi, recommendationsApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { ApiTrack, LibraryEntry } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { hasPermission } from "@/lib/auth/permissions";
import { navigate } from "@/router";
import { collectionTracks, playCollection, type CollectionKind } from "./collections";
import { refreshLibrary } from "./library-actions";
import { useLibraryEntry } from "./library-cache";

/** Something a card or tile stands for: a mix, an album, an artist, a playlist or Liked Songs. */
export interface MenuCollection {
  kind: CollectionKind;
  id: string | null;
  title: string;
  artworkUrl?: string | null;
  /** An album's artist, for "Go to artist". */
  artist?: { id: string; name: string } | null;
}

const MENU_KINDS = new Set<string>(["liked", "playlist", "smart_playlist", "album", "artist", "mix"]);

/** The collection a Your Library entry stands for, or null for folders, dividers and pages. */
export function collectionFromEntry(entry: LibraryEntry): MenuCollection | null {
  if (!MENU_KINDS.has(entry.kind) || (entry.kind !== "liked" && !entry.id)) return null;
  return { kind: entry.kind as CollectionKind, id: entry.id, title: entry.title, artworkUrl: entry.artwork_url ?? entry.cover_urls[0] ?? null };
}

/** Loads the collection's songs for an action; says so when there are none or they can't be loaded. */
async function withTracks(collection: MenuCollection, run: (tracks: ApiTrack[]) => void): Promise<void> {
  try {
    const tracks = await collectionTracks(collection.kind, collection.id);
    if (tracks.length === 0) toast.info(`“${collection.title}” has nothing to play.`);
    else run(tracks);
  } catch (error) {
    toast.error(errorMessage(error, `Couldn’t load “${collection.title}”.`));
  }
}

function offlineKind(kind: CollectionKind): "album" | "playlist" | "liked" | null {
  if (kind === "album" || kind === "liked") return kind;
  return kind === "playlist" || kind === "smart_playlist" ? "playlist" : null;
}

/** Play next and Add to queue for a whole collection (also in Your Library's menu). */
export function CollectionQueueItems({ kit, collection }: { kit: MenuKit; collection: MenuCollection }) {
  return (
    <>
      <kit.Item className={menuItem} onSelect={() => void withTracks(collection, playNext)}>
        Play next
      </kit.Item>
      <kit.Item className={menuItem} onSelect={() => void withTracks(collection, addToQueue)}>
        Add to queue
      </kit.Item>
    </>
  );
}

/** "Add to playlist" for a whole collection: its songs load when a playlist is chosen. */
export function CollectionPlaylistSub({ kit, collection }: { kit: MenuKit; collection: MenuCollection }) {
  const own = collection.kind === "playlist" || collection.kind === "smart_playlist" ? collection.id : null;
  return (
    <AddToPlaylistSub
      kit={kit}
      exclude={own}
      newName={collection.kind === "liked" ? undefined : collection.title}
      trackIds={async () => (await collectionTracks(collection.kind, collection.id)).map((t) => t.id)}
    />
  );
}

/**
 * What can be done with a card's collection: play it, queue it, add it to a playlist, save it (a mix as a playlist;
 * an album, artist or someone else's playlist to Your Library), download it, go to its artist.
 */
export function CollectionMenuItems({ kit, collection }: { kit: MenuKit; collection: MenuCollection }) {
  const queryClient = useQueryClient();
  const { user, features } = useAuth();
  const { kind, id, title } = collection;
  const libraryType = kind === "album" || kind === "artist" ? kind : kind === "playlist" || kind === "smart_playlist" ? "playlist" : null;
  const { entry, loaded } = useLibraryEntry(libraryType && id ? `${libraryType}:${id}` : "");
  const offline = offlineKind(kind);
  const key = offline ? downloadKey(offline, offline === "liked" ? null : id) : null;
  const downloaded = useDownloads((s) => Boolean(key && s.state?.collections.some((c) => c.key === key)));

  const toggleSaved = async () => {
    if (!libraryType || !id) return;
    try {
      if (entry) await favoritesApi.unlike(libraryType, id);
      else await favoritesApi.like(libraryType, id);
      await refreshLibrary(queryClient);
      toast.success(entry ? `Removed ${title} from Your Library` : `Saved ${title} to Your Library`);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t change Your Library."));
    }
  };
  const saveMix = async () => {
    try {
      const playlist = await recommendationsApi.saveMix(id!);
      await refreshLibrary(queryClient);
      toast.success(`Saved as “${playlist.name}”`, { action: { label: "Open", onClick: () => navigate(`/playlist/${playlist.id}`) } });
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t save the mix."));
    }
  };
  const download = () => {
    if (!offline || !user) return;
    if (downloaded && key) {
      void removeDownload(key, title);
      return;
    }
    void withTracks(collection, (tracks) =>
      saveForOffline({ kind: offline, id: offline === "liked" ? null : id, name: title, artworkUrl: collection.artworkUrl ?? null, tracks }, user),
    );
  };

  const play: ReactNode[] = [
    <kit.Item key="play" className={menuItem} onSelect={() => void playCollection(kind, id, title)}>
      Play
    </kit.Item>,
    <kit.Item key="shuffle" className={menuItem} onSelect={() => void playCollection(kind, id, title, { shuffle: true })}>
      Shuffle play
    </kit.Item>,
    <CollectionQueueItems key="queue" kit={kit} collection={collection} />,
  ];
  if (kind === "artist" && id) {
    play.push(
      <kit.Item key="radio" className={menuItem} onSelect={() => void startRadio("artist", id)}>
        Start radio
      </kit.Item>,
    );
  }

  const keep: ReactNode[] = [<CollectionPlaylistSub key="add" kit={kit} collection={collection} />];
  if (kind === "mix" && id && hasPermission(user, "playlists.create")) {
    keep.push(
      <kit.Item key="save-mix" className={menuItem} onSelect={() => void saveMix()}>
        Save as playlist
      </kit.Item>,
    );
  }
  // Your own playlists are always in Your Library; others' playlists, albums and artists can be saved or removed.
  if (libraryType && id && loaded && !entry?.is_owner) {
    keep.push(
      <kit.Item key="library" className={menuItem} onSelect={() => void toggleSaved()}>
        {entry ? "Remove from Your Library" : "Save to Your Library"}
      </kit.Item>,
    );
  }
  if (offline && user && features?.offline_downloads !== false) {
    keep.push(
      <kit.Item key="download" className={menuItem} onSelect={download}>
        {downloaded ? "Remove download" : "Download"}
      </kit.Item>,
    );
  }

  const go: ReactNode[] = [];
  if (collection.artist) {
    go.push(
      <kit.Item key="artist" className={menuItem} onSelect={() => navigate(`/artist/${collection.artist!.id}`)}>
        Go to artist
      </kit.Item>,
    );
  }

  return (
    <>
      {[play, keep, go]
        .filter((group) => group.length > 0)
        .map((group, i) => (
          <Fragment key={i}>
            {i > 0 && <kit.Separator className={menuSeparator} />}
            {group}
          </Fragment>
        ))}
    </>
  );
}

/** Right-click on a card or tile. */
export function CollectionContextMenu({ collection, children }: { collection: MenuCollection; children: ReactNode }) {
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className={menuContent} collisionPadding={8}>
          <CollectionMenuItems kit={ContextMenu} collection={collection} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** The same menu behind a "…" button. */
export function CollectionDropdown({ collection, trigger }: { collection: MenuCollection; trigger: ReactNode }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={menuContent} align="end" collisionPadding={8}>
          <CollectionMenuItems kit={DropdownMenu} collection={collection} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

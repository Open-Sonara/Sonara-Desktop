import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MoreHorizontal, PlusCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui";
import { favoritesApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { EntryDropdown } from "./entry-menu";
import { refreshLibrary } from "./library-actions";
import { useLibraryEntry } from "./library-cache";

export { LIBRARY_KEY, useLibraryEntry } from "./library-cache";

/** Save an album, artist or someone else's playlist to Your Library, or remove it. */
export function SaveToLibraryButton({ type, id, title }: { type: "album" | "artist" | "playlist"; id: string; title: string }) {
  const queryClient = useQueryClient();
  const { entry, loaded } = useLibraryEntry(`${type}:${id}`);
  const [busy, setBusy] = useState(false);
  if (!loaded) return null;
  const saved = Boolean(entry);
  const toggle = async () => {
    setBusy(true);
    try {
      if (saved) await favoritesApi.unlike(type, id);
      else await favoritesApi.like(type, id);
      await refreshLibrary(queryClient);
      toast.success(saved ? `Removed ${title} from Your Library` : `Saved ${title} to Your Library`);
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t change Your Library."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <IconButton
      label={saved ? `Remove ${title} from Your Library` : `Save ${title} to Your Library`}
      tooltip={saved ? "Remove from Your Library" : "Save to Your Library"}
      aria-pressed={saved}
      active={saved}
      size="lg"
      disabled={busy}
      onClick={() => void toggle()}
    >
      {saved ? <CheckCircle2 className="size-7" aria-hidden /> : <PlusCircle className="size-7" aria-hidden />}
    </IconButton>
  );
}

/** The "…" menu of a page whose collection is in Your Library (rename, delete, pin, move…). */
export function EntryMoreButton({ libraryKey, title }: { libraryKey: string; title: string }) {
  const { entry, folders } = useLibraryEntry(libraryKey);
  if (!entry) return null;
  return (
    <EntryDropdown
      entry={entry}
      folders={folders}
      topLevel={!entry.folder_id}
      trigger={
        <IconButton label={`More for ${title}`} tooltip="More" size="lg">
          <MoreHorizontal className="size-7" aria-hidden />
        </IconButton>
      }
    />
  );
}

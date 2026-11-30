import { ArrowDownCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui";
import { errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-provider";
import type { OfflineKind } from "@/lib/offline/bookkeeping";
import { savedCount } from "@/lib/offline/bookkeeping";
import { collectionTracks } from "@/features/library/collections";
import { downloadKey, removeDownload, saveForOffline, useDownloads } from "./use-offline";

/**
 * Download an album, playlist or Liked Songs to this computer, or remove the download. While it downloads, the icon
 * shows progress; downloaded collections are kept in step with the server each time they're saved again.
 */
export function DownloadButton({ kind, id, name, artworkUrl }: { kind: OfflineKind; id: string | null; name: string; artworkUrl: string | null }) {
  const { user, features } = useAuth();
  const key = downloadKey(kind, id);
  const collection = useDownloads((s) => s.state?.collections.find((c) => c.key === key) ?? null);
  const progress = useDownloads((s) => s.state?.progress[key]);
  const stored = useDownloads((s) => s.state?.tracks);
  const [starting, setStarting] = useState(false);
  if (features && features.offline_downloads === false) return null;

  const saved = collection && stored ? savedCount(collection, new Set(stored.map((t) => t.id))) : 0;
  const complete = collection && saved >= collection.trackIds.length;

  if (progress || starting) {
    const label = progress && progress.total > 0 ? `Downloading ${progress.done} of ${progress.total}` : "Preparing the download";
    return (
      <IconButton label={label} size="lg" active disabled>
        <Loader2 className="size-7 animate-spin" aria-hidden />
      </IconButton>
    );
  }

  if (collection) {
    return (
      <IconButton
        label={complete ? `Remove the download of ${name}` : `Downloaded ${saved} of ${collection.trackIds.length}. Remove the download`}
        tooltip={complete ? "Remove download" : `${saved} of ${collection.trackIds.length} downloaded · Remove`}
        size="lg"
        active
        onClick={() => void removeDownload(key, name)}
      >
        <CheckCircle2 className="size-7" aria-hidden />
      </IconButton>
    );
  }

  return (
    <IconButton
      label={`Download ${name}`}
      tooltip="Download"
      size="lg"
      disabled={!user}
      onClick={async () => {
        if (!user) return;
        setStarting(true);
        try {
          const tracks = await collectionTracks(kind, id);
          saveForOffline({ kind, id, name, artworkUrl, tracks }, user);
        } catch (error) {
          toast.error(errorMessage(error, `Couldn’t download “${name}”.`));
        } finally {
          setStarting(false);
        }
      }}
    >
      <ArrowDownCircle className="size-7" aria-hidden />
    </IconButton>
  );
}

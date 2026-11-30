import { useQueryClient } from "@tanstack/react-query";
import { Pencil, RotateCcw } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CoverGrid } from "@/components/artwork";
import { Button, Input } from "@/components/ui";
import { playlistsApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { Playlist } from "@/lib/api/types";
import { recordDetails } from "@/features/undo/playlist-changes";
import { refreshLibrary } from "./library-actions";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

function DetailsForm({ playlist, onDone }: { playlist: Playlist; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [useGenerated, setUseGenerated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const ownCover = !useGenerated && Boolean(playlist.artwork_url);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      let saved = playlist;
      const before = { name: playlist.name, description: playlist.description ?? "" };
      const after = { name: trimmed, description: description.trim() };
      if (after.name !== before.name || after.description !== before.description) {
        saved = await playlistsApi.update(playlist.id, { ...after, expected_version: playlist.version });
        // Ctrl+Z puts the old name and description back (a new picture isn’t undone).
        recordDetails(queryClient, playlist.id, before, after);
      }
      if (file) saved = await playlistsApi.setCover(playlist.id, file);
      else if (useGenerated && playlist.artwork_url) saved = await playlistsApi.resetCover(playlist.id);
      queryClient.setQueryData(queryKeys.playlist(playlist.id), saved);
      await refreshLibrary(queryClient);
      toast.success("Saved");
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Couldn’t save the changes."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mt-5 grid gap-5" onSubmit={submit}>
      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4">
        <div className="grid content-start gap-2">
          <button
            type="button"
            onClick={() => picker.current?.click()}
            aria-label="Choose a picture"
            className="group relative size-[180px] overflow-hidden rounded-md shadow-lg shadow-black/40 [&>*:first-child]:size-full"
          >
            {preview ? (
              <img src={preview} alt="" className="size-full object-cover" />
            ) : (
              <CoverGrid urls={playlist.cover_urls} artwork={ownCover ? playlist.artwork_url : null} size={512} />
            )}
            <span className="absolute inset-0 grid place-items-center bg-black/60 text-sm font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <span className="grid justify-items-center gap-2">
                <Pencil className="size-8" aria-hidden />
                Choose picture
              </span>
            </span>
          </button>
          <input
            ref={picker}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              setError(null);
              setFile(e.target.files?.[0] ?? null);
              setUseGenerated(false);
            }}
          />
          {(file || ownCover) && (
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setUseGenerated(true);
                if (picker.current) picker.current.value = "";
              }}
              className="flex items-center gap-1.5 justify-self-start text-[13px] font-semibold text-muted hover:text-fg"
            >
              <RotateCcw className="size-3.5" aria-hidden /> {file && !playlist.artwork_url ? "Don’t use this picture" : "Use the album mosaic"}
            </button>
          )}
        </div>
        <div className="grid content-start gap-3">
          <label className="grid gap-1.5">
            <span className="text-[13px] font-semibold">Name</span>
            <Input autoFocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-[13px] font-semibold">Description</span>
            <textarea
              value={description}
              maxLength={2000}
              rows={5}
              placeholder="Add an optional description"
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-md border border-line bg-raised px-3.5 py-2.5 text-sm text-fg placeholder:text-muted/70 focus:border-white/40 focus:outline-none"
            />
          </label>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">Pictures: JPEG, PNG, WebP or GIF. The changes show wherever the playlist does, for everyone it’s shared with.</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** "Edit details": a playlist's name, description and picture (for people who may edit it). */
export function PlaylistDetailsDialog({ playlist, open, onOpenChange }: { playlist: Playlist; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-raised p-6 shadow-menu">
          <Dialog.Title className="text-xl font-bold">Edit details</Dialog.Title>
          <Dialog.Description className="sr-only">The name, description and picture of {playlist.name}</Dialog.Description>
          {open && <DetailsForm playlist={playlist} onDone={() => onOpenChange(false)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

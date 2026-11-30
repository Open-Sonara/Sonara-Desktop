import { useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import { createFolder, createPlaylist, deleteEntry, renameEntry, useLibraryDialog } from "./library-actions";

function Frame({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  const close = useLibraryDialog((s) => s.close);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-raised p-6 shadow-menu">
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          {description ? <Dialog.Description className="mt-1 text-sm text-muted">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function NameForm({ label, initial, action, onSubmit }: { label: string; initial: string; action: string; onSubmit: (name: string) => Promise<void> }) {
  const close = useLibraryDialog((s) => s.close);
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = name.trim();
    if (!value) return;
    setBusy(true);
    await onSubmit(value);
    setBusy(false);
    close();
  };
  return (
    <form className="mt-5 grid gap-4" onSubmit={submit}>
      <label className="grid gap-1.5">
        <span className="text-sm font-semibold">{label}</span>
        <Input autoFocus value={name} maxLength={200} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={busy} disabled={!name.trim()}>
          {action}
        </Button>
      </div>
    </form>
  );
}

/** The one place Your Library's dialogs are shown (mounted in the player). */
export function LibraryDialogs() {
  const dialog = useLibraryDialog((s) => s.dialog);
  const close = useLibraryDialog((s) => s.close);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  useEffect(() => setBusy(false), [dialog]);
  if (!dialog) return null;

  switch (dialog.kind) {
    case "create-playlist":
      return (
        <Frame title="New playlist" description={dialog.trackIds?.length ? (dialog.trackIds.length === 1 ? "The song is added to it." : "The songs are added to it.") : undefined}>
          <NameForm label="Name" initial={dialog.name ?? "New playlist"} action="Create" onSubmit={(name) => createPlaylist(queryClient, name, { folderId: dialog.folderId, trackIds: dialog.trackIds })} />
        </Frame>
      );
    case "create-folder":
      return (
        <Frame title="New folder" description="Folders keep your playlists together.">
          <NameForm label="Name" initial="New folder" action="Create" onSubmit={(name) => createFolder(queryClient, name, dialog.parentId ?? null)} />
        </Frame>
      );
    case "rename":
      return (
        <Frame title={dialog.entry.kind === "folder" ? "Rename folder" : "Rename playlist"}>
          <NameForm label="Name" initial={dialog.entry.title} action="Save" onSubmit={(name) => renameEntry(queryClient, dialog.entry, name)} />
        </Frame>
      );
    case "delete": {
      const folder = dialog.entry.kind === "folder";
      return (
        <Frame
          title={`Delete ${dialog.entry.title}?`}
          description={
            folder
              ? "The folder goes; the playlists in it move to the top of Your Library."
              : "The playlist is deleted for everyone it’s shared with. The songs stay in your library."
          }
        >
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await deleteEntry(queryClient, dialog.entry);
                close();
              }}
            >
              Delete
            </Button>
          </div>
        </Frame>
      );
    }
  }
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Dialog } from "radix-ui";
import { useId, useState } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { Button } from "@/components/ui";
import { Spinner } from "@/components/ui";
import { tracksApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import type { Lyrics, LyricsCandidate } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { hasPermission } from "@/lib/auth/permissions";
import { KIND_LABELS, candidateSource, firstLines, lengthNote, replaceNote } from "@/lib/lyrics/preview";
import { cn } from "@/lib/utils";
import { lyricsKey, lyricsQuery } from "./lyrics-view";

/** The song whose lyrics are being changed. */
export interface LyricsTarget {
  id: string;
  title: string;
}

export const useLyricsDialog = create<{ target: LyricsTarget | null; open: (target: LyricsTarget) => void; close: () => void }>()((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));

/** Whether this account may change lyrics (the server asks for the right to edit metadata). */
export function useCanChangeLyrics(): boolean {
  const { user } = useAuth();
  return hasPermission(user, "metadata.edit");
}

const LRCLIB_NOTES: Record<string, string> = {
  disabled: "Looking up lyrics on LRCLIB is turned off on this server, so only the song file’s lyrics are listed.",
  not_searched: "The song needs a title and an artist to be looked up on LRCLIB.",
  unavailable: "LRCLIB couldn’t be reached, so only the song file’s lyrics are listed.",
  error: "LRCLIB couldn’t be searched, so only the song file’s lyrics are listed.",
};

/** Timed lyrics: most lines start with a time such as [01:23.45]. */
export function looksTimed(text: string): boolean {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const timed = lines.filter((l) => /^\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(l)).length;
  return lines.length > 0 && timed >= lines.length / 2;
}

function CandidateCard({ candidate, trackMs, current, onUse, busy }: { candidate: LyricsCandidate; trackMs: number | null; current: Lyrics | undefined; onUse: () => void; busy: boolean }) {
  const note = lengthNote(candidate, trackMs);
  const lines = firstLines(candidate, 3);
  return (
    <li className={cn("rounded-lg border p-4", candidate.current ? "border-brand/50 bg-brand/5" : "border-line")} aria-label={`${candidateSource(candidate)}, ${KIND_LABELS[candidate.kind]}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{candidateSource(candidate)}</p>
          <p className="mt-0.5 text-xs text-muted">
            {[KIND_LABELS[candidate.kind], note, candidate.title && `${candidate.title}${candidate.artist ? ` · ${candidate.artist}` : ""}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        {!candidate.current && (
          <Button size="sm" variant="primary" busy={busy} onClick={onUse} aria-label={`Use the lyrics from ${candidateSource(candidate)}`}>
            Use these
          </Button>
        )}
      </div>
      {lines.length > 0 && <p className="mt-3 whitespace-pre-line text-[13px] leading-relaxed text-fg/75">{lines.join("\n")}</p>}
      {!candidate.current && <p className="mt-2 text-xs text-muted">{replaceNote(current, candidate)}</p>}
    </li>
  );
}

/** Lyrics the song could use: what's stored, the file's own, and LRCLIB's records. */
function FindTab({ target, current, onSaved }: { target: LyricsTarget; current: Lyrics | undefined; onSaved: (lyrics: Lyrics) => void }) {
  const [refresh, setRefresh] = useState(0);
  const [using, setUsing] = useState<string | null>(null);
  const candidates = useQuery({
    queryKey: ["lyrics-candidates", target.id, refresh],
    queryFn: ({ signal }) => tracksApi.lyricsCandidates(target.id, refresh > 0, signal),
    staleTime: 60_000,
  });
  const use = async (candidate: LyricsCandidate) => {
    setUsing(candidate.id);
    try {
      onSaved(await tracksApi.chooseLyrics(target.id, { candidate: candidate.id, offset_ms: 0 }));
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t use these lyrics."));
    } finally {
      setUsing(null);
    }
  };
  if (candidates.isPending) return <Spinner label="Looking for lyrics" className="my-10 justify-center" />;
  if (candidates.isError) return <p className="my-8 text-sm text-danger">{errorMessage(candidates.error, "The lyrics couldn’t be looked up.")}</p>;
  const { items, lrclib, duration_ms } = candidates.data;
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">{items.length === 0 ? "No lyrics were found for this song." : "Pick the lyrics this song should show."}</p>
        <Button size="sm" variant="ghost" onClick={() => setRefresh((n) => n + 1)} disabled={candidates.isFetching}>
          <RefreshCw className={cn("size-3.5", candidates.isFetching && "animate-spin")} aria-hidden /> Search LRCLIB again
        </Button>
      </div>
      {LRCLIB_NOTES[lrclib] && <p className="mt-2 text-xs text-muted">{LRCLIB_NOTES[lrclib]}</p>}
      <ul className="mt-3 grid max-h-[50vh] gap-3 overflow-y-auto pr-1" aria-label="Lyrics found">
        {items.map((candidate) => (
          <CandidateCard key={candidate.id} candidate={candidate} trackMs={duration_ms} current={current} busy={using === candidate.id} onUse={() => void use(candidate)} />
        ))}
      </ul>
    </div>
  );
}

/** Lyrics typed or pasted: plain text, or timed lines ([01:23.45] Words…). */
function WriteTab({ target, current, onSaved }: { target: LyricsTarget; current: Lyrics | undefined; onSaved: (lyrics: Lyrics) => void }) {
  const [text, setText] = useState(current?.lrc ?? current?.plain ?? "");
  const [instrumental, setInstrumental] = useState(current?.status === "instrumental");
  const [busy, setBusy] = useState(false);
  const fieldId = useId();
  const timed = looksTimed(text);
  const save = async () => {
    setBusy(true);
    try {
      const body = instrumental ? { instrumental: true } : timed ? { lrc: text } : { plain: text };
      onSaved(await tracksApi.saveLyrics(target.id, body));
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t save the lyrics."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5 text-sm">
        <label htmlFor={fieldId} className="font-semibold">
          Lyrics
        </label>
        <textarea
          id={fieldId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={instrumental}
          rows={12}
          spellCheck
          placeholder={"Paste or type the lyrics.\nFor lyrics that follow the music, start lines with their time: [01:23.45] …"}
          className="min-h-48 resize-y rounded-md border border-line bg-white/[0.04] p-3 font-mono text-[13px] leading-relaxed text-fg placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 disabled:opacity-50"
        />
      </div>
      <p className="text-xs text-muted">{instrumental ? "The song will be marked as having no lyrics." : timed ? "Timed lyrics: they’ll follow the music." : "Plain text: shown as it is."}</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={instrumental} onChange={(e) => setInstrumental(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
        This song is instrumental (no lyrics)
      </label>
      <div className="flex justify-end">
        <Button variant="primary" busy={busy} disabled={!instrumental && !text.trim()} onClick={() => void save()}>
          Save lyrics
        </Button>
      </div>
    </div>
  );
}

/**
 * Changing a song's lyrics: pick from what's found (the song file, a sidecar .lrc, LRCLIB) or write them. Mounted once
 * in the player; `useLyricsDialog().open(song)` shows it.
 */
export function LyricsDialog() {
  const target = useLyricsDialog((s) => s.target);
  const close = useLyricsDialog((s) => s.close);
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"find" | "write">("find");
  const current = useQuery({ ...lyricsQuery(target?.id ?? ""), enabled: Boolean(target) });
  const [resetting, setResetting] = useState(false);

  const saved = (lyrics: Lyrics) => {
    if (!target) return;
    queryClient.setQueryData(lyricsKey(target.id), lyrics);
    void queryClient.invalidateQueries({ queryKey: ["lyrics-candidates", target.id] });
    toast.success(lyrics.status === "instrumental" ? `“${target.title}” is marked as instrumental` : `Lyrics saved for “${target.title}”`);
    close();
  };
  const reset = async () => {
    if (!target) return;
    setResetting(true);
    try {
      const lyrics = await tracksApi.resetLyrics(target.id);
      queryClient.setQueryData(lyricsKey(target.id), lyrics);
      void queryClient.invalidateQueries({ queryKey: ["lyrics-candidates", target.id] });
      toast.success(`“${target.title}” uses its own lyrics again`);
      close();
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t reset the lyrics."));
    } finally {
      setResetting(false);
    }
  };

  return (
    <Dialog.Root
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) {
          close();
          setTab("find");
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-raised p-6 shadow-menu">
          <Dialog.Title className="truncate text-xl font-bold">Lyrics for “{target?.title}”</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted">Choose the lyrics this song shows, everywhere in Sonara, or write them yourself.</Dialog.Description>
          <div role="tablist" aria-label="How to change the lyrics" className="mt-4 flex gap-2">
            {(
              [
                ["find", "Find lyrics"],
                ["write", "Write lyrics"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={cn("h-8 rounded-full px-4 text-[13px] font-semibold", tab === value ? "bg-fg text-panel" : "bg-white/[0.07] text-fg hover:bg-white/[0.12]")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4">
            {target && current.isSuccess && tab === "find" && <FindTab target={target} current={current.data} onSaved={saved} />}
            {target && current.isSuccess && tab === "write" && <WriteTab key={target.id} target={target} current={current.data} onSaved={saved} />}
            {target && current.isPending && <Spinner className="my-10 justify-center" />}
          </div>
          {current.data?.locked && (
            <div className="mt-5 flex items-center justify-between gap-4 border-t border-line pt-4">
              <p className="text-xs text-muted">These lyrics were chosen or edited by hand, so lookups and rescans leave them alone.</p>
              <Button size="sm" variant="ghost" busy={resetting} onClick={() => void reset()}>
                Use the song file’s lyrics again
              </Button>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

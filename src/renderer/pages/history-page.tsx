import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, EyeOff, History, Trash2 } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ActionRow, CollectionHeader, Page, PageError, PageSkeleton } from "@/components/page";
import { ListFilter } from "@/components/list-filter";
import { TrackList } from "@/components/track-list";
import { Button, EmptyState } from "@/components/ui";
import { playedAt } from "@/features/history/played-at";
import { matchesFilter } from "@/features/library/track-filter";
import { playTracks } from "@/features/player/actions";
import { historyApi, meApi } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { queryKeys } from "@/lib/api/query-keys";
import type { HistoryItem } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { forgetWaitingPlays } from "@/lib/player/play-reporting";
import { useCollectionPlaying } from "./use-collection-playing";

const PAGE = 100;
/** New plays show up while the page is open (a play counts after 30 seconds), and when the window comes back. */
const REFRESH_MS = 30_000;

/** The time now, a minute at a time, so "5 minutes ago" keeps up. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Your listening history: the songs you played, newest first, with when; play from any of them, or clear it. */
export function HistoryPage() {
  const { user, applyUser } = useAuth();
  const queryClient = useQueryClient();
  const now = useNow();
  const [filter, setFilter] = useState("");
  const [clearing, setClearing] = useState(false);
  const [turningOn, setTurningOn] = useState(false);
  const history = useInfiniteQuery({
    queryKey: queryKeys.history,
    queryFn: ({ pageParam }) => historyApi.list({ limit: PAGE, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: "always",
  });
  const { playing, current, toggle } = useCollectionPlaying("history", null);

  if (history.isPending) return <PageSkeleton />;
  if (history.isError) return <PageError error={history.error} onRetry={() => void history.refetch()} what="Your listening history" />;

  const items = history.data.pages.flatMap((page) => page.items);
  const tracks = items.map((item) => item.track);
  const visible: HistoryItem[] = filter.trim() ? items.filter((item) => matchesFilter(item.track, filter)) : items;
  const context = { type: "history", id: null };

  const turnOn = async () => {
    setTurningOn(true);
    try {
      applyUser(await meApi.update({ history_enabled: true }));
      toast.success("Listening history is on");
    } catch (error) {
      toast.error(errorMessage(error, "Couldn’t turn on listening history."));
    } finally {
      setTurningOn(false);
    }
  };

  return (
    <Page label="Listening history">
      <CollectionHeader
        cover={
          <div className="grid place-items-center rounded-md bg-gradient-to-br from-[#4f5bd5] to-[#1f2563] text-white">
            <History className="size-[38%]" aria-hidden />
          </div>
        }
        kind="Your listening"
        title="Listening history"
        description="The songs you’ve played, newest first. A play counts once you’ve listened for 30 seconds or half the song."
        details={user ? <span className="font-semibold text-fg">{user.display_name || user.username}</span> : undefined}
      />
      {user && !user.history_enabled && (
        <div role="status" className="mb-2 flex flex-wrap items-center gap-3 rounded-lg bg-raised px-4 py-3 text-sm">
          <EyeOff className="size-4 shrink-0 text-muted" aria-hidden />
          <p className="min-w-0 flex-1">Listening history is off, so new plays aren’t recorded. What’s here stays until you clear it.</p>
          <Button size="sm" busy={turningOn} onClick={() => void turnOn()}>
            Turn it on
          </Button>
        </div>
      )}
      <ActionRow
        playLabel="Play your listening history"
        playing={playing}
        disabled={tracks.length === 0}
        onPlay={() => (current ? toggle() : playTracks(tracks, 0, context))}
        onShuffle={() => playTracks(tracks, 0, context, { shuffle: true })}
      >
        {items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setClearing(true)}>
            <Trash2 className="size-4" aria-hidden /> Clear history
          </Button>
        )}
        {items.length > 0 && <ListFilter value={filter} onChange={setFilter} label="Search in your history" />}
      </ActionRow>
      {items.length === 0 ? (
        <EmptyState icon={<Clock3 />} title="Nothing played yet" description="Songs you listen to show up here, newest first, on every device you use Sonara on." />
      ) : visible.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">Nothing in your history matches “{filter.trim()}”.</p>
      ) : (
        <TrackList
          label="Listening history"
          tracks={visible.map((item) => item.track)}
          onPlay={(i) => playTracks(tracks, items.indexOf(visible[i]!), context)}
          meta={{
            label: "Played",
            cell: (i) => {
              const item = visible[i];
              return item ? <time dateTime={item.played_at} title={new Date(item.played_at).toLocaleString()}>{playedAt(item.played_at, now)}</time> : null;
            },
          }}
        />
      )}
      {history.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button busy={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
            Show more
          </Button>
        </div>
      )}
      <ClearHistoryDialog
        open={clearing}
        onOpenChange={setClearing}
        onConfirm={async () => {
          try {
            await historyApi.clear();
            await forgetWaitingPlays(); // plays this computer still holds, too
            await queryClient.invalidateQueries({ queryKey: queryKeys.history });
            setFilter("");
            toast.success("Listening history cleared");
            setClearing(false);
          } catch (error) {
            toast.error(errorMessage(error, "Couldn’t clear your listening history."));
          }
        }}
      />
    </Page>
  );
}

/** Asks first: clearing deletes every play and the statistics built from them, for good. */
function ClearHistoryDialog({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-raised p-6 shadow-menu">
          <Dialog.Title className="text-lg font-bold">Clear your listening history?</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted">
            This deletes every play Sonara recorded for you, from every device, and the statistics built from them. It can’t be undone.
          </Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                } finally {
                  setBusy(false);
                }
              }}
            >
              Clear history
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

import { Download, Heart, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { Artwork } from "@/components/artwork";
import { Page } from "@/components/page";
import { Button, EmptyState, IconButton, PageTitle } from "@/components/ui";
import { desktop } from "@/desktop/api";
import { removeDownload, useDownloads } from "@/features/offline/use-offline";
import { FROM_LIBRARY } from "@/features/player/play-source";
import { collectionBytes, OFFLINE_QUALITIES, savedCount, type OfflineCollection, type OfflineQuality } from "@/lib/offline/bookkeeping";
import type { Track } from "@/lib/player/types";
import { formatBytes } from "@/lib/utils/format";
import { Link } from "@/router";
import { usePlayerStore } from "@/stores/player-store";

function routeFor(c: OfflineCollection): string {
  return c.kind === "liked" ? "/liked" : `/${c.kind}/${c.id}`;
}

/** What's downloaded to this computer: plays without a connection to the server. */
export function DownloadsPage() {
  const state = useDownloads((s) => s.state);
  const quality = useDownloads((s) => s.quality);
  const setQuality = useDownloads((s) => s.setQuality);
  const [clearing, setClearing] = useState(false);

  if (!state) return null;
  const tracks = new Map(state.tracks.map((t) => [t.id, t]));
  const stored = new Set(tracks.keys());

  const play = (c: OfflineCollection, shuffle = false) => {
    const list = c.trackIds.map((id) => tracks.get(id)?.track).filter((t): t is Track => Boolean(t));
    if (list.length === 0) return;
    const player = usePlayerStore.getState();
    if (shuffle !== player.shuffle) player.toggleShuffle();
    player.setQueue(list, shuffle ? Math.floor(Math.random() * list.length) : 0, { autoplay: true, context: { type: c.kind, id: c.id }, source: FROM_LIBRARY });
  };

  return (
    <Page label="Downloads">
      <PageTitle className="px-1 pt-4">Downloads</PageTitle>
      <p className="mt-1 px-1 text-sm text-muted">
        {formatBytes(state.bytes)} on this computer
        {state.freeBytes !== null && ` · ${formatBytes(state.freeBytes)} free`}
      </p>
      {state.problem && (
        <p role="alert" className="mt-4 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          {state.problem}
        </p>
      )}

      {state.collections.length === 0 ? (
        <EmptyState
          icon={<Download />}
          title="Nothing downloaded yet"
          description="Download albums, playlists or your Liked Songs with the download button on their page. They play here even without a connection to your server."
        />
      ) : (
        <ul className="mt-6 grid gap-1">
          {state.collections.map((c) => {
            const progress = state.progress[c.key];
            const saved = savedCount(c, stored);
            return (
              <li key={c.key} className="group flex items-center gap-4 rounded-md p-2 hover:bg-hover">
                {c.kind === "liked" ? (
                  <div className="grid size-14 place-items-center rounded-md bg-gradient-to-br from-brand to-[#8f2e0e] text-white">
                    <Heart className="size-6" fill="currentColor" aria-hidden />
                  </div>
                ) : (
                  <Artwork src={c.artworkUrl} size={128} className="size-14" />
                )}
                <div className="grid min-w-0 flex-1">
                  <Link to={routeFor(c)} className="truncate text-[15px] font-medium hover:underline">
                    {c.name}
                  </Link>
                  <span className="truncate text-[13px] text-muted">
                    {c.kind === "liked" ? "Playlist" : c.kind === "album" ? "Album" : "Playlist"} ·{" "}
                    {progress ? `Downloading ${progress.done} of ${progress.total}` : `${saved} of ${c.trackIds.length} songs`} · {formatBytes(collectionBytes(c, tracks))}
                  </span>
                </div>
                <IconButton label={`Play ${c.name}`} onClick={() => play(c)} disabled={saved === 0}>
                  <Play className="size-5" fill="currentColor" aria-hidden />
                </IconButton>
                <IconButton label={`Remove the download of ${c.name}`} tooltip="Remove download" onClick={() => void removeDownload(c.key, c.name)}>
                  <Trash2 className="size-[18px]" aria-hidden />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-10 max-w-xl px-1" aria-labelledby="download-quality">
        <h2 id="download-quality" className="text-lg font-bold">
          Download quality
        </h2>
        <p className="mt-1 text-sm text-muted">Applies to new downloads.</p>
        <div className="mt-3 grid gap-2" role="radiogroup" aria-labelledby="download-quality">
          {OFFLINE_QUALITIES.map((q) => (
            <label key={q.value} className="flex items-center gap-3 rounded-md border border-line px-3 py-2.5 hover:bg-hover">
              <input type="radio" name="quality" value={q.value} checked={quality === q.value} onChange={() => setQuality(q.value as OfflineQuality)} className="accent-[var(--color-brand)]" />
              <span className="font-medium">{q.label}</span>
              <span className="text-[13px] text-muted">{q.hint}</span>
            </label>
          ))}
        </div>
        {state.collections.length > 0 && (
          <Button
            variant="danger"
            className="mt-6"
            busy={clearing}
            onClick={async () => {
              setClearing(true);
              try {
                await desktop().offline.clear();
              } finally {
                setClearing(false);
              }
            }}
          >
            Remove all downloads
          </Button>
        )}
      </section>
    </Page>
  );
}

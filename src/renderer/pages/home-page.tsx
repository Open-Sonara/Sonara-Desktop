import { useQuery } from "@tanstack/react-query";
import { Heart, Play } from "lucide-react";
import { useMemo } from "react";
import { Artwork, CoverGrid } from "@/components/artwork";
import { MediaCard, Shelf } from "@/components/media-card";
import { Page, PageError } from "@/components/page";
import { TrackContextMenu } from "@/components/track-menu";
import { Skeleton } from "@/components/ui";
import { CollectionContextMenu, collectionFromEntry } from "@/features/library/collection-menu";
import { entryRoute, playCollection } from "@/features/library/collections";
import { playTracks } from "@/features/player/actions";
import { recommendationsApi, workspaceApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import type { ApiTrack, LibraryEntry } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-provider";
import { artistNames } from "@/lib/player/types";
import { greetingForHour } from "@/lib/utils/format";
import { Link } from "@/router";

/** Recently played: wide tiles at the top, like a shortcut grid. Right-click for more. */
function RecentTile({ entry }: { entry: LibraryEntry }) {
  const route = entryRoute(entry);
  const menu = collectionFromEntry(entry);
  if (!route) return null;
  const tile = (
    <div className="group relative flex h-16 items-center gap-3 overflow-hidden rounded-md bg-white/[0.07] pr-3 transition-colors hover:bg-white/[0.14]">
      {entry.kind === "liked" ? (
        <div className="grid size-16 shrink-0 place-items-center bg-gradient-to-br from-brand to-[#8f2e0e] text-white">
          <Heart className="size-6" fill="currentColor" aria-hidden />
        </div>
      ) : entry.cover_urls.length >= 4 ? (
        <CoverGrid urls={entry.cover_urls} artwork={entry.artwork_url} className="size-16 rounded-none" />
      ) : (
        <Artwork src={entry.artwork_url ?? entry.cover_urls[0]} size={128} className="size-16 rounded-none" kind={entry.kind === "artist" ? "person" : "music"} />
      )}
      <Link to={route} className="min-w-0 flex-1 truncate text-[15px] font-semibold after:absolute after:inset-0 after:content-['']">
        {entry.title}
      </Link>
      <button
        type="button"
        aria-label={`Play ${entry.title}`}
        onClick={() => void playCollection(entry.kind, entry.id, entry.title)}
        className="z-10 grid size-10 shrink-0 place-items-center rounded-full bg-brand text-brand-fg opacity-0 shadow-lg shadow-black/40 transition-opacity hover:bg-brand-hover group-hover:opacity-100 focus-visible:opacity-100"
      >
        <Play className="size-4 translate-x-px" fill="currentColor" aria-hidden />
      </button>
    </div>
  );
  return menu ? <CollectionContextMenu collection={menu}>{tile}</CollectionContextMenu> : tile;
}

/** A recommended song; right-click for the song menu. */
function TrackTile({ track, onPlay }: { track: ApiTrack; onPlay: () => void }) {
  return (
    <TrackContextMenu track={track}>
      <div className="group flex items-center gap-3 rounded-md p-2 hover:bg-hover">
        <button type="button" aria-label={`Play ${track.title}`} onClick={onPlay} className="relative shrink-0">
          <Artwork src={track.artwork_url} size={64} className="size-12" />
          <span className="absolute inset-0 grid place-items-center rounded-md bg-black/50 opacity-0 group-hover:opacity-100">
            <Play className="size-5 text-white" fill="currentColor" aria-hidden />
          </span>
        </button>
        <div className="grid min-w-0">
          <span className="truncate text-[14px] font-medium">{track.title}</span>
          <span className="truncate text-[13px] text-muted">{artistNames(track)}</span>
        </div>
      </div>
    </TrackContextMenu>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const tz = useMemo(() => -new Date().getTimezoneOffset(), []);
  const recent = useQuery({ queryKey: ["workspace", "recent"], queryFn: () => workspaceApi.recent(8), staleTime: 60_000 });
  const home = useQuery({ queryKey: queryKeys.home(tz), queryFn: () => recommendationsApi.home(tz), staleTime: 5 * 60_000 });
  const greeting = greetingForHour(new Date().getHours());

  return (
    <Page label="Home" className="bg-gradient-to-b from-brand/15 via-transparent to-transparent bg-[length:100%_320px] bg-no-repeat">
      <h1 className="px-1 pt-4 text-3xl font-bold tracking-tight">
        {greeting}
        {user ? `, ${user.display_name || user.username}` : ""}
      </h1>
      {recent.isPending ? (
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : (
        (recent.data?.items.length ?? 0) > 0 && (
          <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
            {recent.data!.items.filter((e) => entryRoute(e)).slice(0, 8).map((entry) => (
              <RecentTile key={entry.key} entry={entry} />
            ))}
          </div>
        )
      )}

      {home.isError ? (
        <div className="mt-10">
          <PageError error={home.error} onRetry={() => void home.refetch()} what="Recommendations" />
        </div>
      ) : home.isPending ? (
        <div className="mt-10 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : (
        home.data.sections.map((section) =>
          section.mixes.length > 0 ? (
            <Shelf key={section.id} title={section.title} subtitle={section.subtitle}>
              {section.mixes.slice(0, 12).map((mix) => (
                <MediaCard
                  key={mix.id}
                  to={`/mix/${encodeURIComponent(mix.id)}`}
                  title={mix.title}
                  subtitle={mix.subtitle ?? `${mix.track_count} songs`}
                  artwork={mix.artwork_urls[0] ?? null}
                  covers={mix.artwork_urls}
                  onPlay={() => void playCollection("mix", mix.id, mix.title)}
                  menu={{ kind: "mix", id: mix.id, title: mix.title, artworkUrl: mix.artwork_urls[0] ?? null }}
                />
              ))}
            </Shelf>
          ) : section.tracks.length > 0 ? (
            <section key={section.id} className="mt-8">
              <h2 className="mb-2 px-1 text-xl font-bold tracking-tight">{section.title}</h2>
              {section.subtitle && <p className="-mt-1 mb-2 px-1 text-[13px] text-muted">{section.subtitle}</p>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-x-4">
                {section.tracks.slice(0, 12).map((track, i) => (
                  <TrackTile key={track.id} track={track} onPlay={() => playTracks(section.tracks, i, { type: "home", id: null })} />
                ))}
              </div>
            </section>
          ) : null,
        )
      )}
      {home.data?.cold_start && (
        <p className="mt-10 px-1 text-sm text-muted">Recommendations get better as you listen. Play some music and come back.</p>
      )}
    </Page>
  );
}

import { useQuery } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { useMemo } from "react";
import { CoverGrid } from "@/components/artwork";
import { ActionRow, CollectionHeader, Page, PageError, PageSkeleton } from "@/components/page";
import { TrackList } from "@/components/track-list";
import { IconButton } from "@/components/ui";
import { CollectionDropdown } from "@/features/library/collection-menu";
import { playTracks } from "@/features/player/actions";
import { recommendationsApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/api/query-keys";
import { formatLongDuration, totalDurationMs } from "@/lib/library/track-mapping";
import { useCollectionPlaying } from "./use-collection-playing";

export function MixPage({ id }: { id: string }) {
  const tz = useMemo(() => -new Date().getTimezoneOffset(), []);
  const mix = useQuery({ queryKey: queryKeys.mix(id, tz), queryFn: () => recommendationsApi.mix(id, tz), staleTime: 5 * 60_000 });
  const { playing, current, toggle } = useCollectionPlaying("mix", id);
  if (mix.isPending) return <PageSkeleton />;
  if (mix.isError) return <PageError error={mix.error} onRetry={() => void mix.refetch()} what="This mix" />;
  const m = mix.data;
  const context = { type: "mix", id };
  const covers = [...new Set(m.tracks.map((t) => t.artwork_url).filter((u): u is string => Boolean(u)))].slice(0, 4);
  return (
    <Page label={m.title}>
      <CollectionHeader
        cover={<CoverGrid urls={covers} artwork={null} size={512} />}
        kind="Mix"
        title={m.title}
        description={m.subtitle}
        details={
          <span>
            {m.tracks.length} songs, {formatLongDuration(totalDurationMs(m.tracks))}
          </span>
        }
      />
      <ActionRow
        playLabel={`Play ${m.title}`}
        playing={playing}
        disabled={m.tracks.length === 0}
        onPlay={() => (current ? toggle() : playTracks(m.tracks, 0, context))}
        onShuffle={() => playTracks(m.tracks, 0, context, { shuffle: true })}
      >
        <CollectionDropdown
          collection={{ kind: "mix", id, title: m.title, artworkUrl: covers[0] ?? null }}
          trigger={
            <IconButton label={`More for ${m.title}`} tooltip="More" size="lg">
              <MoreHorizontal className="size-7" aria-hidden />
            </IconButton>
          }
        />
      </ActionRow>
      <TrackList label={`Songs in ${m.title}`} tracks={m.tracks} onPlay={(i) => playTracks(m.tracks, i, context)} />
    </Page>
  );
}

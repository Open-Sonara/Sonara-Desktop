import { useEffect, useRef } from "react";
import { radioApi } from "@/lib/api/endpoints";
import { excludeIds, newRadioTracks, parseRadioContext, shouldExtendRadio } from "@/lib/discovery/discovery";
import { isPlayable, toPlayerTrack } from "@/lib/library/track-mapping";
import { sourceOfContext } from "@/lib/player/queue";
import { usePlaybackSettings } from "@/stores/playback-settings-store";
import { usePlayerStore } from "@/stores/player-store";
import { withoutExplicit } from "@/features/settings/app-prefs";

/**
 * Keeps a radio station going (the web player's rule): when the queue is a few songs from its end, more of the
 * station is fetched and added, until the server has nothing new. Only while this computer plays: an app that is just
 * open holds the station paused, and extending it there would save its copy over the queue of the device that plays.
 */
export function RadioContinuation() {
  const context = usePlayerStore((s) => s.context);
  const index = usePlayerStore((s) => s.index);
  const length = usePlayerStore((s) => s.queue.length);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const pending = useRef(false);
  const exhausted = useRef<string | null>(null);
  const station = context?.type === "radio" ? context.id : null;

  useEffect(() => {
    if (!station || !isPlaying || !shouldExtendRadio({ context, index, length, pending: pending.current, exhausted: exhausted.current === station })) return;
    const parsed = parseRadioContext(context);
    if (!parsed) return;
    pending.current = true;
    const queued = usePlayerStore.getState().queue.map((e) => e.track.id);
    const request = parsed.kind === "track" ? radioApi.track(parsed.seed, excludeIds(queued)) : radioApi.artist(parsed.seed, excludeIds(queued));
    request
      .then(({ tracks }) => {
        const state = usePlayerStore.getState();
        if (state.context?.id !== station) return;
        const fresh = withoutExplicit(newRadioTracks(tracks, state.queue.map((e) => e.track.id)).filter(isPlayable));
        if (fresh.length === 0) exhausted.current = station;
        else state.addToQueue(fresh.map(toPlayerTrack), sourceOfContext(context));
      })
      .catch(() => undefined)
      .finally(() => {
        pending.current = false;
      });
  }, [station, context, index, length, isPlaying]);

  return null;
}

/** Autoplay: while the queue's last song plays (repeat off), similar music is added so playback continues. */
export function AutoplayContinuation() {
  const autoplay = usePlaybackSettings((s) => s.prefs.autoplay);
  const context = usePlayerStore((s) => s.context);
  const index = usePlayerStore((s) => s.index);
  const length = usePlayerStore((s) => s.queue.length);
  const repeat = usePlayerStore((s) => s.repeat);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const tried = useRef<string | null>(null);

  useEffect(() => {
    if (!autoplay || !isPlaying || repeat !== "off" || length === 0 || index !== length - 1 || context?.type === "radio") return;
    const current = usePlayerStore.getState().queue[index];
    if (!current || tried.current === current.uid) return;
    tried.current = current.uid;
    const queued = usePlayerStore.getState().queue.map((e) => e.track.id);
    radioApi
      .track(current.track.id, excludeIds(queued), undefined, "autoplay")
      .then(({ tracks }) => {
        const state = usePlayerStore.getState();
        if (state.queue[state.queue.length - 1]?.uid !== current.uid) return;
        const fresh = withoutExplicit(newRadioTracks(tracks, state.queue.map((e) => e.track.id)).filter(isPlayable));
        if (fresh.length > 0) state.addToQueue(fresh.map(toPlayerTrack), { kind: "autoplay" });
      })
      .catch(() => undefined);
  }, [autoplay, context, index, length, repeat, isPlaying]);

  return null;
}

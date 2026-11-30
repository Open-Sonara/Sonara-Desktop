import { usePlayerStore } from "@/stores/player-store";

/** Whether the player is playing this collection right now (its big button then pauses). */
export function useCollectionPlaying(type: string, id: string | null): { playing: boolean; current: boolean; toggle: () => void } {
  const current = usePlayerStore((s) => s.context?.type === type && (s.context?.id ?? null) === id && s.queue.length > 0);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const togglePlay = usePlayerStore((s) => s.togglePlay);
  return { playing: current && isPlaying, current, toggle: togglePlay };
}

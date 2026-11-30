import { useQuery } from "@tanstack/react-query";
import { workspaceApi } from "@/lib/api/endpoints";
import type { LibraryEntry } from "@/lib/api/types";

export const LIBRARY_KEY = ["workspace", "library", "sidebar"] as const;

/** Your Library as the sidebar loaded it (shared cache): an entry by key, and the folders. */
export function useLibraryEntry(key: string): { entry: LibraryEntry | null; folders: LibraryEntry[]; loaded: boolean } {
  const library = useQuery({ queryKey: LIBRARY_KEY, queryFn: () => workspaceApi.library({ filter: "all", sort: "custom" }), staleTime: 30_000 });
  const items = library.data?.items ?? [];
  return { entry: items.find((e) => e.key === key) ?? null, folders: items.filter((e) => e.kind === "folder"), loaded: library.isSuccess };
}

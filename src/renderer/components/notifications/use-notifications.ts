import type { QueryClient } from "@tanstack/react-query";

/**
 * The web app shows live notifications in its bell; the player has no bell, so the Connect bridge's notification
 * events are ignored here.
 */
export function applyLiveNotification(_queryClient: QueryClient, _notification: unknown, _unread?: number): void {}

import { useEffect } from "react";
import { useLoadedAppState } from "@/desktop/app-state";
import { useAuth } from "@/lib/auth/auth-provider";
import { playOutbox, setReportingSession } from "@/lib/player/play-reporting";
import { knownListener, rememberListener } from "./known-listener";

/**
 * Songs played while the server can't be reached wait on this computer (the shared play outbox) and are sent once it
 * can. The shared audio engine says who is signed in; this adds what only this app knows: that the server is away, and
 * who was signed in when the app already starts without it. Mounted after the audio engine, so it has the last word.
 */
export function OfflinePlays() {
  const { user, features, offline } = useAuth();
  const origin = useLoadedAppState().server?.origin ?? null;
  const userId = user?.id ?? null;
  const version = features?.playback_events ?? 1;

  useEffect(() => {
    if (origin && userId) rememberListener(origin, { id: userId, version });
  }, [origin, userId, version]);

  useEffect(() => {
    setReportingSession({ away: offline });
    const known = offline && !userId && origin ? knownListener(origin) : null;
    if (known) setReportingSession({ account: known.id, version: known.version });
    if (!offline) void playOutbox.flush();
  }, [origin, userId, offline]);

  useEffect(() => () => setReportingSession({ away: false }), []);
  return null;
}

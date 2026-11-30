import type { PlaybackState } from "../shared/ipc";

const TEXT_LIMIT = 200;

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return clean ? clean.slice(0, TEXT_LIMIT) : null;
}

/** A playback report from the web UI, checked field by field (anything else is dropped). */
export function parsePlayback(raw: unknown): PlaybackState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const available = r.available === true;
  return {
    available,
    playing: available && r.playing === true,
    canPrevious: available && r.canPrevious === true,
    canNext: available && r.canNext === true,
    title: text(r.title),
    artist: text(r.artist),
    device: text(r.device),
  };
}

/** "Title — Artist", "Title", or null. */
export function nowPlayingLine(state: PlaybackState | null): string | null {
  if (!state?.available || !state.title) return null;
  return state.artist ? `${state.title} — ${state.artist}` : state.title;
}

/** The tray icon's tooltip. Windows cuts tooltips at 127 characters. */
export function trayTooltip(state: PlaybackState | null): string {
  const line = nowPlayingLine(state);
  if (!line) return "Sonara";
  const where = state?.device ? ` (on ${state.device})` : "";
  const full = `Sonara — ${line}${where}`;
  return full.length <= 127 ? full : `${full.slice(0, 126)}…`;
}

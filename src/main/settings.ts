import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { SavedServer } from "../shared/ipc";

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

export interface Settings {
  servers: SavedServer[];
  /** The server the window opens. Null shows the picker. */
  current: string | null;
  window: WindowBounds | null;
  /** Closing the window keeps Sonara (and the music) running in the tray. */
  closeToTray: boolean;
  /** The one-time "still running in the tray" notice was shown. */
  trayHintShown: boolean;
  /** The installer's `/SERVER=` address that was already added, so it isn't applied again. */
  presetApplied: string | null;
  zoomLevel: number;
  /** Chromium's GPU acceleration; off helps with graphics drivers that misbehave. Applies after a restart. */
  hardwareAcceleration: boolean;
  /** Show what’s playing on Discord (off unless turned on: it shares what the person listens to). */
  discordPresence: boolean;
  /** Show the album cover in the Discord status (Discord loads it from the server's public cover link). */
  discordCover: boolean;
}

export const MAX_SERVERS = 20;

export const DEFAULT_SETTINGS: Settings = {
  servers: [],
  current: null,
  window: null,
  closeToTray: true,
  trayHintShown: false,
  presetApplied: null,
  zoomLevel: 0,
  hardwareAcceleration: true,
  discordPresence: false,
  discordCover: true,
};

/** An http(s) origin exactly as `URL.origin` writes it, or null. */
export function cleanOrigin(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin === value ? value : null;
  } catch {
    return null;
  }
}

function cleanDate(value: unknown): string | null {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? value : null;
}

function cleanBounds(value: unknown): WindowBounds | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const n = (key: string) => (typeof v[key] === "number" && Number.isFinite(v[key]) ? Math.round(v[key] as number) : null);
  const [x, y, width, height] = [n("x"), n("y"), n("width"), n("height")];
  if (x === null || y === null || width === null || height === null || width < 200 || height < 200) return null;
  return { x, y, width, height, maximized: v.maximized === true };
}

/** Settings from disk, with anything missing, unknown or malformed replaced by the defaults. */
export function parseSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const r = raw as Record<string, unknown>;
  const servers: SavedServer[] = [];
  if (Array.isArray(r.servers)) {
    for (const item of r.servers) {
      if (!item || typeof item !== "object") continue;
      const s = item as Record<string, unknown>;
      const origin = cleanOrigin(s.origin);
      if (!origin || servers.some((x) => x.origin === origin)) continue;
      servers.push({
        origin,
        version: typeof s.version === "string" && s.version.length <= 64 ? s.version : null,
        addedAt: cleanDate(s.addedAt) ?? new Date(0).toISOString(),
        lastUsedAt: cleanDate(s.lastUsedAt),
      });
      if (servers.length >= MAX_SERVERS) break;
    }
  }
  const current = cleanOrigin(r.current);
  const zoom = typeof r.zoomLevel === "number" && Number.isFinite(r.zoomLevel) ? Math.min(Math.max(r.zoomLevel, -3), 5) : 0;
  return {
    servers,
    current: current && servers.some((s) => s.origin === current) ? current : null,
    window: cleanBounds(r.window),
    closeToTray: typeof r.closeToTray === "boolean" ? r.closeToTray : DEFAULT_SETTINGS.closeToTray,
    trayHintShown: r.trayHintShown === true,
    presetApplied: typeof r.presetApplied === "string" && r.presetApplied.length <= 2048 ? r.presetApplied : null,
    zoomLevel: zoom,
    hardwareAcceleration: r.hardwareAcceleration !== false,
    discordPresence: r.discordPresence === true,
    discordCover: r.discordCover !== false,
  };
}

/** Adds the server (or refreshes it) and makes it the one the window opens. Most recently used first. */
export function rememberServer(settings: Settings, origin: string, version: string | null, now: Date): Settings {
  const stamp = now.toISOString();
  const existing = settings.servers.find((s) => s.origin === origin);
  const entry: SavedServer = {
    origin,
    version: version ?? existing?.version ?? null,
    addedAt: existing?.addedAt ?? stamp,
    lastUsedAt: stamp,
  };
  const others = settings.servers.filter((s) => s.origin !== origin);
  return { ...settings, servers: [entry, ...others].slice(0, MAX_SERVERS), current: origin };
}

export function forgetServer(settings: Settings, origin: string): Settings {
  return {
    ...settings,
    servers: settings.servers.filter((s) => s.origin !== origin),
    current: settings.current === origin ? null : settings.current,
  };
}

/** Settings in one small JSON file, written atomically (temporary file, then rename). */
export class SettingsStore {
  private value: Settings;

  constructor(private readonly file: string) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // Missing or unreadable: start from the defaults.
    }
    this.value = parseSettings(raw);
  }

  get(): Settings {
    return this.value;
  }

  update(change: (settings: Settings) => Settings): Settings {
    this.value = change(this.value);
    this.save();
    return this.value;
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const temp = `${this.file}.tmp`;
      writeFileSync(temp, `${JSON.stringify(this.value, null, 2)}\n`, "utf8");
      renameSync(temp, this.file);
    } catch (error) {
      console.error("Couldn't save settings", error);
    }
  }
}

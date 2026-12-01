import { randomUUID } from "node:crypto";
import { createConnection, type Socket } from "node:net";
import { join } from "node:path";
import type { DiscordStatus, PresenceState } from "../shared/ipc";

/**
 * Sonara's Discord application: Discord shows its name ("Listening to Sonara") and icon. Tests and builds of their own
 * can use another with SONARA_DESKTOP_DISCORD_APP_ID. Empty: the integration isn't offered.
 */
export const OFFICIAL_DISCORD_APP_ID = "1577198072914509935";

export function discordAppId(env: NodeJS.ProcessEnv = process.env): string {
  return (env.SONARA_DESKTOP_DISCORD_APP_ID ?? OFFICIAL_DISCORD_APP_ID).trim();
}

/** Discord's local connection: named pipes on Windows, sockets elsewhere (also inside Flatpak and Snap). */
export function ipcPaths(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string[] {
  if (env.SONARA_DESKTOP_DISCORD_IPC) return [env.SONARA_DESKTOP_DISCORD_IPC];
  const numbers = Array.from({ length: 10 }, (_, i) => i);
  if (platform === "win32") return numbers.map((i) => `\\\\?\\pipe\\discord-ipc-${i}`);
  const base = env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || "/tmp";
  const dirs = [base, join(base, "app", "com.discordapp.Discord"), join(base, "snap.discord")];
  return dirs.flatMap((dir) => numbers.map((i) => join(dir, `discord-ipc-${i}`)));
}

export const enum Op {
  Handshake = 0,
  Frame = 1,
  Close = 2,
  Ping = 3,
  Pong = 4,
}

/** One message: the opcode and the JSON's length (little-endian 32-bit), then the JSON. */
export function encodeFrame(op: Op, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(json.length, 4);
  return Buffer.concat([header, json]);
}

/** Whole messages at the start of `buffer`, and what's left over (a message still arriving). */
export function decodeFrames(buffer: Buffer): { frames: { op: number; data: unknown }[]; rest: Buffer } {
  const frames: { op: number; data: unknown }[] = [];
  let offset = 0;
  while (buffer.length - offset >= 8) {
    const op = buffer.readInt32LE(offset);
    const length = buffer.readInt32LE(offset + 4);
    if (buffer.length - offset - 8 < length) break;
    const body = buffer.subarray(offset + 8, offset + 8 + length).toString("utf8");
    let data: unknown = null;
    try {
      data = JSON.parse(body);
    } catch {
      data = null;
    }
    frames.push({ op, data });
    offset += 8 + length;
  }
  return { frames, rest: buffer.subarray(offset) };
}

/** Sonara’s icon: the picture when there’s no cover, and the small badge on a cover. */
export const SONARA_ICON = "https://raw.githubusercontent.com/Open-Sonara/Sonara-Desktop/main/build/icon.png";

/** Discord takes image addresses of up to 256 characters. */
const IMAGE_URL_LIMIT = 256;

/** Host names only this computer or its own network can reach (Discord's image proxy, on the internet, can't). */
const LOCAL_SUFFIXES = [".localhost", ".local", ".lan", ".home", ".internal", ".intranet", ".corp", ".home.arpa"];

function privateIPv4(host: string): boolean {
  const parts = host.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
}

/**
 * A cover address Discord can load: https, a public host name or address (not this computer or a home network), no
 * user name or password, short enough. Anything else gives null, and Sonara’s icon shows instead.
 */
export function publicImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > IMAGE_URL_LIMIT) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  // IPv6 addresses are left out: the ones a home server has are rarely reachable from outside.
  if (!host.includes(".") || host.startsWith("[") || host === "localhost" || LOCAL_SUFFIXES.some((s) => host.endsWith(s)) || privateIPv4(host)) return null;
  return url.href.length <= IMAGE_URL_LIMIT ? url.href : null;
}

/** Pads a one-character line (invisible). */
const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);

/** Discord wants 2 to 128 characters in each line. */
function line(text: string | null | undefined, fallback: string): string {
  const value = (text ?? "").trim() || fallback;
  const cut = value.length > 128 ? `${value.slice(0, 127)}…` : value;
  return cut.length < 2 ? cut + ZERO_WIDTH_SPACE : cut;
}

/**
 * What Discord shows: "Listening to Sonara" on the profile with the song, the artist, the album (over the picture) and,
 * while it plays, a bar of how far along it is; the member list shows the song. Nothing while nothing plays.
 */
export function buildActivity(state: PresenceState | null, now = Date.now()): Record<string, unknown> | null {
  if (!state || !state.playing || !state.title) return null;
  const activity: Record<string, unknown> = {
    type: 2, // Listening
    // The member list and the short status show the song (“♫ Midnight Drive”) instead of the app’s name.
    status_display_type: 2, // Details
    // The first line is what the member list shows: “Wither by As We Burn”. The album goes under it (the artist
    // when there’s no album).
    details: line(state.artist ? `${state.title} by ${state.artist}` : state.title, "A song"),
    state: line(state.album ?? state.artist, "Sonara"),
    // The album cover when there's one Discord can load, with Sonara's icon as a badge on it; otherwise the icon.
    assets: state.imageUrl
      ? { large_image: state.imageUrl, large_text: line(state.album ?? state.title, "Sonara"), small_image: SONARA_ICON, small_text: "Sonara" }
      : { large_image: SONARA_ICON, large_text: line(state.album ?? "Sonara", "Sonara") },
  };
  if (state.positionMs !== null && state.durationMs) {
    const start = now - Math.max(0, state.positionMs);
    activity.timestamps = { start, end: start + state.durationMs };
  }
  return activity;
}

/**
 * Shows what's playing on the person's Discord, through the Discord app on this computer. Connects when turned on,
 * tries again now and then while Discord isn't running, and clears the status when turned off or when nothing plays.
 */
export class DiscordPresence {
  private socket: Socket | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private ready = false;
  private enabled = false;
  private state: PresenceState | null = null;
  private retry: NodeJS.Timeout | null = null;
  private statusValue: DiscordStatus = "off";

  constructor(
    private readonly appId: string,
    private readonly onStatus: (status: DiscordStatus) => void,
    private readonly paths: string[] = ipcPaths(),
    private readonly retryMs = 15_000,
  ) {}

  get status(): DiscordStatus {
    return this.statusValue;
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (enabled) this.connect();
    else {
      this.send(null);
      this.disconnect();
      this.setStatus("off");
    }
  }

  /** What's playing now (null: nothing). Sent at once when connected, otherwise once Discord is reached. */
  update(state: PresenceState | null): void {
    this.state = state;
    if (this.ready) this.send(buildActivity(state));
  }

  dispose(): void {
    this.enabled = false;
    this.disconnect();
  }

  private setStatus(status: DiscordStatus): void {
    if (status === this.statusValue) return;
    this.statusValue = status;
    this.onStatus(status);
  }

  private connect(index = 0): void {
    if (!this.enabled || this.socket) return;
    if (!this.appId) {
      this.setStatus("unavailable");
      return;
    }
    if (index >= this.paths.length) {
      this.setStatus("not-running");
      this.scheduleRetry();
      return;
    }
    this.setStatus("connecting");
    const socket = createConnection(this.paths[index]!);
    let opened = false;
    socket.once("connect", () => {
      opened = true;
      this.socket = socket;
      socket.write(encodeFrame(Op.Handshake, { v: 1, client_id: this.appId }));
    });
    socket.on("data", (chunk: Buffer) => this.receive(chunk));
    socket.on("error", () => {
      // Not this pipe: try the next one.
      if (!opened) this.connect(index + 1);
    });
    socket.on("close", () => {
      if (!opened) return;
      this.socket = null;
      this.ready = false;
      this.buffer = Buffer.alloc(0);
      if (this.enabled) {
        this.setStatus("not-running");
        this.scheduleRetry();
      }
    });
  }

  private receive(chunk: Buffer): void {
    const { frames, rest } = decodeFrames(Buffer.concat([this.buffer, chunk]));
    this.buffer = rest;
    for (const frame of frames) {
      const data = frame.data as { cmd?: string; evt?: string } | null;
      if (frame.op === Op.Ping) this.socket?.write(encodeFrame(Op.Pong, frame.data));
      else if (frame.op === Op.Close) this.disconnect();
      else if (frame.op === Op.Frame && data?.cmd === "DISPATCH" && data.evt === "READY") {
        this.ready = true;
        this.setStatus("connected");
        this.send(buildActivity(this.state));
      } else if (frame.op === Op.Frame && data?.evt === "ERROR") this.setStatus("error");
    }
  }

  private send(activity: Record<string, unknown> | null): void {
    if (!this.ready || !this.socket) return;
    this.socket.write(encodeFrame(Op.Frame, { cmd: "SET_ACTIVITY", args: { pid: process.pid, activity }, nonce: randomUUID() }));
  }

  private scheduleRetry(): void {
    if (this.retry || !this.enabled) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, this.retryMs);
  }

  private disconnect(): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const socket = this.socket;
    this.socket = null;
    this.ready = false;
    this.buffer = Buffer.alloc(0);
    socket?.destroy();
  }
}

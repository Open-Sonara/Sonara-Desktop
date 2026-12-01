import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { mkdir, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { artworkUrl, ARTWORK_SIZES } from "../renderer/lib/library/track-mapping";
import {
  changedTracks,
  collectionKey,
  offlineDownloadUrl,
  planSync,
  tracksOnlyIn,
  type OfflineCollection,
  type OfflineKind,
  type OfflineQuality,
} from "../renderer/lib/offline/bookkeeping";
import type { Track } from "../renderer/lib/player/types";
import { headerValue, readLimited, type UpstreamResponse } from "./upstream";

/**
 * Offline listening: downloaded tracks and their artwork as files in the app's data folder (one folder per server),
 * with an index of what belongs to which saved album, playlist or Liked Songs. The API proxy plays these files instead
 * of streaming whenever a track is downloaded, so the player needs no special offline path.
 */

export interface OfflineUser {
  id: string;
  username: string;
  display_name: string;
}

export interface OfflineTrackFile {
  id: string;
  size: number;
  quality: OfflineQuality;
  savedAt: number;
  type: string;
  track: Track;
  /** The saved file's media key (the download's `X-Sonara-Media-Key`, else the track's): tells when the file changed. */
  media_key?: string | null;
}

interface OfflineIndex {
  version: 1;
  user: OfflineUser | null;
  collections: OfflineCollection[];
  tracks: Record<string, OfflineTrackFile>;
  art: Record<string, { file: string; type: string }>;
}

export interface OfflineProgress {
  done: number;
  total: number;
  failed: number;
}

/** A song in a download that’s running: waiting its turn, or how much of it has arrived (null: size unknown). */
export interface TrackDownload {
  waiting: boolean;
  fraction: number | null;
}

export interface OfflineState {
  user: OfflineUser | null;
  collections: OfflineCollection[];
  tracks: OfflineTrackFile[];
  bytes: number;
  freeBytes: number | null;
  /** Where this server's downloads are kept. */
  folder: string | null;
  progress: Record<string, OfflineProgress>;
  /** Songs in downloads that are running, by id. */
  downloading: Record<string, TrackDownload>;
  /** The last save that stopped early, in words. */
  problem: string | null;
}

export interface SaveRequest {
  kind: OfflineKind;
  id: string | null;
  name: string;
  artworkUrl: string | null;
  tracks: Track[];
  quality: OfflineQuality;
  formats: string[];
  user: OfflineUser;
}

export type Fetcher = (path: string, signal?: AbortSignal) => Promise<UpstreamResponse>;

const MIN_FREE_BYTES = 500 * 1024 * 1024;
/** Refusals that apply to every song (the account's or the server's limits): the rest of the save isn't tried. */
const STOPPING_REFUSALS = new Set(["offline_disabled", "quota_exhausted", "quota_unavailable", "approval_required", "playback_restricted", "cloud_playback_suspended"]);
const TRACK_STREAM = /^\/api\/v1\/tracks\/([0-9a-fA-F-]{36})\/stream$/;

const emptyIndex = (): OfflineIndex => ({ version: 1, user: null, collections: [], tracks: {}, art: {} });

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/** `bytes=500-` / `bytes=0-1023` → an inclusive range within `size`, or null for anything else. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  const match = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!match || size === 0) return null;
  const [, from = "", to = ""] = match;
  if (!from && !to) return null;
  let start: number;
  let end: number;
  if (!from) {
    start = Math.max(0, size - Number(to));
    end = size - 1;
  } else {
    start = Number(from);
    end = to ? Math.min(Number(to), size - 1) : size - 1;
  }
  if (start > end || start >= size) return null;
  return { start, end };
}

/** The track id when a request path streams a track. */
export function streamedTrackId(pathname: string): string | null {
  return TRACK_STREAM.exec(pathname)?.[1]?.toLowerCase() ?? null;
}

/** Why the server refused a download: its error code and message. */
interface Refusal {
  message: string;
  code: string;
}

/** The server's reason for refusing a download, or null when it gave none. */
async function refusalOf(response: UpstreamResponse): Promise<Refusal | null> {
  try {
    const body = JSON.parse(await readLimited(response.body, 64 * 1024)) as { error?: { code?: unknown; message?: unknown } };
    const { code, message } = body.error ?? {};
    return typeof code === "string" && typeof message === "string" && message ? { code, message: message.slice(0, 300) } : null;
  } catch {
    response.body.resume();
    return null;
  }
}

export class OfflineStore {
  private dir: string | null = null;
  private index: OfflineIndex = emptyIndex();
  private progress: Record<string, OfflineProgress> = {};
  private downloading: Record<string, TrackDownload> = {};
  private problem: string | null = null;
  private freeBytes: number | null = null;
  private jobs: Promise<void> = Promise.resolve();
  private abort = new AbortController();
  /** Why the server last refused a song's download (its message and code), while a save runs. */
  private refusal: Refusal | null = null;
  /** The account signed in to this server (null: nobody, or not confirmed yet). */
  private account: string | null = null;

  constructor(
    private readonly root: string,
    private readonly onChange: () => void,
    /** A song’s download moved on (often: throttle it). */
    private readonly onTrackProgress: () => void = () => undefined,
  ) {}

  /** Songs in downloads that are running, by id. */
  trackProgress(): Record<string, TrackDownload> {
    return { ...this.downloading };
  }

  private setTrack(id: string, value: TrackDownload | null): void {
    if (value) this.downloading[id] = value;
    else delete this.downloading[id];
    this.onTrackProgress();
  }

  /**
   * Who is signed in (the server's user id; null: nobody, or not confirmed yet). Downloads are another account's
   * until they match: hidden, and never played, so signing out or another person signing in doesn't hand them over.
   */
  setAccount(userId: string | null): void {
    if (userId === this.account) return;
    if (this.account !== null) {
      // The previous account's downloads in progress stop (they would go on with the next person's session).
      this.abort.abort();
      this.abort = new AbortController();
      this.progress = {};
      this.downloading = {};
      this.onTrackProgress();
    }
    this.account = userId;
    this.onChange();
  }

  /** The downloads belong to the signed-in account. */
  private open(): boolean {
    return this.account !== null && this.index.user?.id === this.account;
  }

  /** Switches to the downloads of another server (or none). */
  useServer(origin: string | null): void {
    this.abort.abort();
    this.abort = new AbortController();
    this.progress = {};
    this.downloading = {};
    this.problem = null;
    this.dir = origin ? join(this.root, hash(origin)) : null;
    this.index = emptyIndex();
    if (this.dir) {
      try {
        const raw = JSON.parse(readFileSync(join(this.dir, "index.json"), "utf8")) as OfflineIndex;
        if (raw?.version === 1) this.index = { ...emptyIndex(), ...raw };
      } catch {
        // Nothing downloaded from this server yet.
      }
    }
    void this.refreshFreeSpace();
  }

  state(): OfflineState {
    const open = this.open();
    const tracks = open ? Object.values(this.index.tracks) : [];
    return {
      user: open ? this.index.user : null,
      collections: open ? [...this.index.collections].sort((a, b) => b.savedAt - a.savedAt) : [],
      tracks,
      bytes: tracks.reduce((sum, t) => sum + t.size, 0),
      freeBytes: this.freeBytes,
      folder: open ? this.dir : null,
      progress: { ...this.progress },
      downloading: { ...this.downloading },
      problem: this.problem,
    };
  }

  hasTrack(id: string): boolean {
    return this.open() && Boolean(this.index.tracks[id.toLowerCase()]);
  }

  /** Saves (or re-syncs) a collection in the background; one save at a time. Only for the signed-in account. */
  save(request: SaveRequest, fetch: Fetcher): void {
    if (this.account === null || request.user.id !== this.account) return;
    const key = collectionKey(request.kind, request.id);
    this.progress[key] = { done: 0, total: 0, failed: 0 };
    this.onChange();
    const signal = this.abort.signal;
    this.jobs = this.jobs.then(() => this.runSave(request, key, fetch, signal)).catch((error: unknown) => {
      this.problem = error instanceof Error ? error.message : "Couldn’t download everything.";
    }).finally(() => {
      delete this.progress[key];
      void this.refreshFreeSpace().then(() => this.onChange());
    });
  }

  /** Resolves once the saves asked for so far are done. */
  idle(): Promise<void> {
    return this.jobs;
  }

  async remove(key: string): Promise<void> {
    if (!this.open()) return;
    await this.forget(tracksOnlyIn(this.index.collections, key));
    this.index.collections = this.index.collections.filter((c) => c.key !== key);
    await this.persist();
    await this.refreshFreeSpace();
    this.onChange();
  }

  /** Removes every download of this server. */
  async clear(): Promise<void> {
    if (!this.open()) return;
    this.abort.abort();
    this.abort = new AbortController();
    this.progress = {};
    this.downloading = {};
    this.onTrackProgress();
    if (this.dir) await rm(this.dir, { recursive: true, force: true });
    const user = this.index.user;
    this.index = { ...emptyIndex(), user };
    await this.persist();
    await this.refreshFreeSpace();
    this.onChange();
  }

  /** A downloaded track as the API would stream it (Range requests included), or null when it isn't downloaded. */
  serveTrack(id: string, range: string | null): Response | null {
    const record = this.open() ? this.index.tracks[id.toLowerCase()] : undefined;
    if (!record || !this.dir) return null;
    const file = join(this.dir, "tracks", record.id);
    const part = parseRange(range, record.size);
    const headers = new Headers({ "content-type": record.type, "accept-ranges": "bytes", "x-sonara-offline": "1" });
    if (part) {
      headers.set("content-range", `bytes ${part.start}-${part.end}/${record.size}`);
      headers.set("content-length", String(part.end - part.start + 1));
      const stream = createReadStream(file, { start: part.start, end: part.end });
      return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status: 206, headers });
    }
    headers.set("content-length", String(record.size));
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>, { status: 200, headers });
  }

  /** Saved artwork for an exact artwork URL (`/api/v1/…?size=128`). */
  serveArt(pathAndQuery: string): Response | null {
    const art = this.open() ? this.index.art[pathAndQuery] : undefined;
    if (!art || !this.dir) return null;
    const stream = createReadStream(join(this.dir, "art", art.file));
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      status: 200,
      headers: { "content-type": art.type, "cache-control": "max-age=3600", "x-sonara-offline": "1" },
    });
  }

  private async runSave(request: SaveRequest, key: string, fetch: Fetcher, signal: AbortSignal): Promise<void> {
    // Signed out, or someone else signed in, while it waited its turn.
    if (!this.dir || request.user.id !== this.account) return;
    if (this.index.user && this.index.user.id !== request.user.id) {
      // Someone else signed in on this server: the previous person's downloads go.
      await rm(this.dir, { recursive: true, force: true });
      this.index = emptyIndex();
    }
    this.index.user = request.user;
    await mkdir(join(this.dir, "tracks"), { recursive: true });
    await mkdir(join(this.dir, "art"), { recursive: true });
    this.problem = null;

    const trackIds = request.tracks.map((t) => t.id.toLowerCase());
    // Songs whose file changed on the server since they were saved (a new version) are downloaded again.
    const changed = changedTracks(new Map(Object.entries(this.index.tracks)), request.tracks.map((t) => ({ id: t.id.toLowerCase(), media_key: t.media_key })));
    const plan = planSync(this.index.collections, key, trackIds, new Set(Object.keys(this.index.tracks)), changed);
    const previous = this.index.collections.find((c) => c.key === key);
    const collection: OfflineCollection = {
      key,
      kind: request.kind,
      id: request.id,
      name: request.name,
      artworkUrl: request.artworkUrl,
      trackIds,
      savedAt: previous?.savedAt ?? Date.now(),
      syncedAt: Date.now(),
    };
    this.index.collections = [collection, ...this.index.collections.filter((c) => c.key !== key)];
    await this.forget(plan.orphaned);
    await this.persist();

    const byId = new Map(request.tracks.map((t) => [t.id.toLowerCase(), t]));
    const progress: OfflineProgress = { done: 0, total: plan.download.length, failed: 0 };
    this.progress[key] = progress;
    for (const id of plan.download) this.downloading[id] = { waiting: true, fraction: null };
    this.onTrackProgress();
    this.onChange();
    await this.saveArtwork(request.artworkUrl, fetch, signal);
    this.refusal = null;

    for (const [index, id] of plan.download.entries()) {
      if (signal.aborted) {
        for (const left of plan.download) delete this.downloading[left];
        this.onTrackProgress();
        return;
      }
      await this.refreshFreeSpace();
      if (this.freeBytes !== null && this.freeBytes < MIN_FREE_BYTES) {
        throw new Error("There isn’t enough free disk space for more downloads.");
      }
      const track = byId.get(id);
      const ok = track ? await this.saveTrack(track, request, fetch, signal) : false;
      this.setTrack(id, null);
      if (ok) progress.done += 1;
      else progress.failed += 1;
      // saveTrack sets it (TypeScript can't see that through the call).
      const refused = this.refusal as Refusal | null;
      if (!ok && refused && STOPPING_REFUSALS.has(refused.code)) {
        // The server won't send any of them (offline downloads turned off, a quota reached…): stop asking.
        const rest = plan.download.slice(index + 1);
        for (const left of rest) this.setTrack(left, null);
        progress.failed += rest.length;
        this.onChange();
        break;
      }
      this.onChange();
    }
    if (progress.failed > 0) {
      const refused = this.refusal as Refusal | null;
      const why = refused ? ` ${refused.message}` : "";
      this.problem = `${progress.failed} of ${progress.total} tracks in “${request.name}” couldn’t be downloaded.${why}`;
    }
    this.refusal = null;
  }

  private async saveTrack(track: Track, request: SaveRequest, fetch: Fetcher, signal: AbortSignal): Promise<boolean> {
    if (!this.dir) return false;
    const id = track.id.toLowerCase();
    const temp = join(this.dir, "tracks", `${id}.part`);
    try {
      const response = await fetch(offlineDownloadUrl(track.stream_url, request.quality, request.formats), signal);
      if (response.status !== 200) {
        this.refusal = await refusalOf(response);
        return false;
      }
      // How much has arrived, for the ring next to the song (unknown when the server doesn’t say the size).
      const total = Number(headerValue(response.headers, "content-length")) || 0;
      let received = 0;
      this.setTrack(id, { waiting: false, fraction: total ? 0 : null });
      response.body.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (total) this.setTrack(id, { waiting: false, fraction: Math.min(1, received / total) });
      });
      await pipeline(response.body, createWriteStream(temp), { signal });
      await rename(temp, join(this.dir, "tracks", id));
      const size = (await stat(join(this.dir, "tracks", id))).size;
      this.index.tracks[id] = {
        id,
        size,
        quality: request.quality,
        savedAt: Date.now(),
        type: headerValue(response.headers, "content-type") ?? "audio/mpeg",
        track,
        media_key: headerValue(response.headers, "x-sonara-media-key") ?? track.media_key ?? null,
      };
      await this.saveArtwork(track.artwork_url, fetch, signal);
      await this.persist();
      return true;
    } catch {
      await rm(temp, { force: true });
      return false;
    }
  }

  private async saveArtwork(url: string | null, fetch: Fetcher, signal: AbortSignal): Promise<void> {
    if (!url || !this.dir) return;
    for (const size of ARTWORK_SIZES) {
      const key = artworkUrl(url, size);
      if (!key || this.index.art[key]) continue;
      try {
        const response = await fetch(key, signal);
        if (response.status !== 200) {
          response.body.resume();
          continue;
        }
        const file = hash(key);
        await pipeline(response.body, createWriteStream(join(this.dir, "art", file)), { signal });
        this.index.art[key] = { file, type: headerValue(response.headers, "content-type") ?? "image/webp" };
      } catch {
        // Artwork is a nicety; the track still plays.
      }
    }
  }

  private async forget(ids: string[]): Promise<void> {
    if (!this.dir) return;
    for (const id of ids) {
      delete this.index.tracks[id];
      await rm(join(this.dir, "tracks", id), { force: true });
    }
  }

  private async persist(): Promise<void> {
    if (!this.dir) return;
    await mkdir(this.dir, { recursive: true });
    const file = join(this.dir, "index.json");
    await writeFile(`${file}.tmp`, JSON.stringify(this.index), "utf8");
    await rename(`${file}.tmp`, file);
  }

  private async refreshFreeSpace(): Promise<void> {
    try {
      await mkdir(this.root, { recursive: true });
      const info = await statfs(this.root);
      this.freeBytes = Number(info.bavail) * Number(info.bsize);
    } catch {
      this.freeBytes = null;
    }
  }
}

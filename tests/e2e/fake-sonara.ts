import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Just enough of the Sonara API for the player's end-to-end tests: sign-in with a session cookie, Your Library, Home,
 * one album with two short tracks (generated WAV files, Range requests included), lyrics and the queue.
 */

export const TOKEN = "test-session-token";
/** A second account on the same server (sam / secret), with a session of its own. */
const SAM_TOKEN = "test-session-token-sam";
const USER_ID = "11111111-1111-4111-8111-111111111111";
export const ALBUM_ID = "22222222-2222-4222-8222-222222222222";
const ARTIST = { id: "33333333-3333-4333-8333-333333333333", name: "Aurora Lane" };
export const TRACK_IDS = ["44444444-4444-4444-8444-444444444441", "44444444-4444-4444-8444-444444444442"];
/** The album cover (a one-pixel PNG), and the public link the server hands out for it (the Discord status uses it). */
const ARTWORK_ID = "55555555-5555-4555-8555-555555555555";
const COVER_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
export const PUBLIC_COVER = `https://covers.example.com/api/v1/public/artwork/${ARTWORK_ID}?sig=e2e`;

function wav(seconds: number, rate = 8000): Buffer {
  const samples = rate * seconds;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 6000), i * 2);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const AUDIO = wav(20);

const track = (id: string, n: number) => ({
  id,
  title: n === 1 ? "Night Drive" : "Neon Rain",
  artists: [ARTIST],
  album: { id: ALBUM_ID, title: "City Lights" },
  album_artist: ARTIST,
  duration_ms: 20_000,
  track_number: n,
  disc_number: 1,
  year: 2026,
  explicit: n === 2,
  version_tags: [],
  artwork_url: `/api/v1/artwork/${ARTWORK_ID}`,
  stream_url: `/api/v1/tracks/${id}/stream`,
  added_at: "2026-11-01T00:00:00Z",
  format: null,
  liked: false,
});

const TRACKS = TRACK_IDS.map((id, i) => track(id, i + 1));

/** A mix on Home ("Made for you"), with the album's songs. */
const MIX = { id: "daily-1", kind: "daily", title: "Daily Mix 1", subtitle: "Aurora Lane and more" };

const user = {
  id: USER_ID,
  username: "zoey",
  display_name: "Zoey",
  email: null,
  is_active: true,
  roles: ["user"],
  permissions: ["library.view", "library.stream", "playlists.create", "acquisition.request", "metadata.edit"],
  history_enabled: true,
  email_verified: false,
  two_factor_enabled: false,
  password_set: true,
  restrictions: { hide_explicit: false, library_root_ids: [] },
  created_at: "2026-11-01T00:00:00Z",
  last_login_at: "2026-11-30T00:00:00Z",
};

const session = {
  user,
  preferences: { theme: "dark", accent_color: null, streaming_quality: "original", custom_bitrate_kbps: null, preferences: {} },
  csrf_token: "csrf",
  session: { id: "55555555-5555-4555-8555-555555555555", expires_at: "2027-02-01T00:00:00Z" },
  features: { offline_downloads: true, webhooks: false, single_sign_on: false, demo: null, playback_events: 2 },
};

const entry = (kind: string, id: string | null, title: string, subtitle: string | null, actions: string[] = ["play", "shuffle", "pin", "open"]) => ({
  key: id ? `${kind}:${id}` : kind,
  kind,
  id,
  title,
  subtitle,
  description: null,
  artwork_url: null,
  cover_urls: [],
  folder_id: null,
  position: null,
  pinned: false,
  creator: null,
  is_owner: true,
  track_count: 2,
  duration_ms: 40_000,
  added_at: null,
  last_played_at: null,
  play_count: 0,
  hidden: false,
  actions,
  destination: null,
});

type Entry = ReturnType<typeof entry>;

const playlist = (id: string, name: string) => ({
  id,
  name,
  description: "",
  kind: "manual",
  folder_id: null,
  visibility: "private",
  collaborative: false,
  owner: { id: USER_ID, username: "zoey", display_name: "Zoey" },
  is_owner: true,
  access: { role: "owner", can_edit: true, can_share: true, can_add: true, can_remove: true, can_remove_own: true, can_reorder: true },
  member_count: 1,
  entry_count: 0,
  duration_ms: 0,
  version: 1,
  artwork_url: null,
  cover_urls: [],
  created_at: "2026-11-30T00:00:00Z",
  updated_at: "2026-11-30T00:00:00Z",
});

/** LRCLIB's record for a song in the test library (plain lyrics), as a lyrics candidate. */
const LRCLIB_CANDIDATE = {
  id: "lrclib:1",
  source: "lrclib",
  current: false,
  provider_id: "1" as string | null,
  title: "Night Drive" as string | null,
  artist: "Aurora Lane" as string | null,
  album: "City Lights" as string | null,
  duration_ms: 20_000,
  duration_match: true,
  signature: true,
  kind: "plain",
  synced: false,
  word_synced: false,
  instrumental: false,
  lines: [] as { time_ms: number; text: string; words: never[] }[],
  plain: "Different words here\nAnd more of them" as string | null,
  lrc: null,
  offset_ms: 0,
  locked: false,
};

const LYRICS = {
  track_id: TRACK_IDS[0],
  status: "found",
  source: "user",
  synced: true,
  word_synced: false,
  lines: [
    { time_ms: 0, text: "Headlights on the highway", words: [] },
    { time_ms: 4000, text: "Neon in the rain", words: [] },
    { time_ms: 9000, text: "We drive until the morning", words: [] },
  ],
  plain: null,
  lrc: null,
  language: "en",
  offset_ms: 0,
  locked: false,
  fetched_at: null,
  next_retry_at: null,
  error: null,
  lookup: "not_needed",
  share: "disabled",
  share_reason: null,
  can_report: false,
};

const VIDEO_PREFERENCES = { prefer_video: false, auto_acquire: "never", playlist_ids: [] as string[], artist_ids: [] as string[], quality: "auto" };

export interface PlayReport {
  client_event_id: string;
  track_id: string;
  played_ms: number;
  final: boolean;
  client?: string;
  offline?: boolean;
  source_kind?: string;
  source_ref?: string;
  late: boolean;
}

export interface FakeSonara {
  origin: string;
  /** Requests the server saw, as "METHOD /path" with whether they carried the session token. */
  seen: { path: string; authorized: boolean }[];
  /** The account's preferences as last saved (PUT /me/preferences). */
  preferences(): typeof session.preferences;
  /** A playlist's songs, in order, by title. */
  playlistTitles(name: string): string[];
  /** A slot in a playlist for a song that isn’t in the library (shown as <title>). */
  addMissing(playlist: string, title: string, artist: string): void;
  /** A download into a playlist, 42% done; `finishDownload` completes it and adds its song to the playlist. */
  addDownload(playlist: string, title: string, artist: string): string;
  finishDownload(id: string): void;
  /** A playlist's description. */
  playlistDescription(name: string): string | undefined;
  /** The account's video preferences as last saved. */
  videoPreferences(): typeof VIDEO_PREFERENCES;
  /** Stream responses the server is still sending (started, neither finished nor closed by the client). */
  openStreams(): number;
  /** Songs saved to Liked Songs (PUT /me/favorites/track/…), by id. */
  likedTracks(): string[];
  /** Changes a song’s lyrics on the server, as the website would. */
  setLyrics(trackId: string, lines: string[], spacingMs?: number): void;
  /** A counted play of a song, `minutesAgo` minutes ago (the server records plays from the player's reports). */
  addPlay(trackId: string, minutesAgo: number): void;
  /** Whether the account keeps a listening history (PATCH /me). */
  historyEnabled(): boolean;
  /** Plays as the player reported them, one by one or (`late`) together after they had waited. */
  reports(): PlayReport[];
  close(): Promise<void>;
}

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
  });
}

export interface FakeSonaraOptions {
  /** Serve every song as a WAV this long at CD sample rate (big enough that the app reads it while it plays). */
  audioSeconds?: number;
  /** Answer changes (anything but GET) this much later, like a slower server or machine (the change is made at once). */
  writeDelayMs?: number;
  /** Send audio slowly (a pause between 64 KB chunks), so a download can be watched as it goes. */
  slowAudioMs?: number;
  /** The account starts with its listening history turned off. */
  historyOff?: boolean;
}

export async function startFakeSonara(port = 0, options: FakeSonaraOptions = {}): Promise<FakeSonara> {
  const audio = options.audioSeconds ? wav(options.audioSeconds, 44_100) : AUDIO;
  let openStreams = 0;
  const liked = new Set<string>();
  type StoredLyrics = Omit<typeof LYRICS, "status" | "source" | "plain" | "lrc" | "lines"> & { status: string; source: string | null; plain: string | null; lrc: string | null; lines: { time_ms: number; text: string; words: never[] }[] };
  const lyricsStore = new Map<string, StoredLyrics>();
  const lyricsOf = (trackId: string): StoredLyrics => lyricsStore.get(trackId) ?? { ...LYRICS, track_id: trackId };
  const seen: FakeSonara["seen"] = [];
  let counter = 0;
  const newId = () => `77777777-7777-4777-8777-${String(++counter).padStart(12, "0")}`;
  const library: Entry[] = [entry("liked", null, "Liked Songs", null), entry("album", ALBUM_ID, "City Lights", `Album · ${ARTIST.name}`, ["play", "shuffle", "pin", "remove", "open"])];
  const names = new Map<string, string>();
  let preferences = structuredClone(session.preferences);
  let videoPreferences = structuredClone(VIDEO_PREFERENCES);
  let historyEnabled = !options.historyOff;
  const reports: PlayReport[] = [];
  let plays: { played_at: string; played_ms: number; completed: boolean; track: (typeof TRACKS)[number] }[] = [];
  const me = (asSam = false) => ({
    ...session,
    user: asSam ? { ...user, id: "11111111-1111-4111-8111-111111111112", username: "sam", display_name: "Sam" } : { ...user, history_enabled: historyEnabled },
    preferences,
  });
  const songs = new Map<string, { id: string; track: (typeof TRACKS)[number] | null; missing?: { title: string; artist: string } }[]>();
  const downloads: { id: string; state: string; progress: number; title: string; artist: string; target_playlist_id: string; track: (typeof TRACKS)[number] }[] = [];
  const descriptions = new Map<string, string>();
  const versions = new Map<string, number>();
  const playlistOut = (id: string) => ({ ...playlist(id, names.get(id)!), description: descriptions.get(id) ?? "", entry_count: songs.get(id)?.length ?? 0, version: versions.get(id) ?? 1 });
  const bump = (id: string) => versions.set(id, (versions.get(id) ?? 1) + 1);
  const idFor = (name: string) => [...names].find(([, n]) => n === name)?.[0];
  /** Sends audio in chunks as the client reads it, counting the response as open until it ends or is dropped. */
  const sendAudio = (res: ServerResponse, body: Buffer): void => {
    openStreams += 1;
    let done = false;
    const settle = () => {
      if (!done) openStreams -= 1;
      done = true;
    };
    res.on("finish", settle);
    res.on("close", settle);
    let offset = 0;
    const write = () => {
      while (offset < body.length) {
        const chunk = body.subarray(offset, offset + 64 * 1024);
        offset += chunk.length;
        if (options.slowAudioMs) {
          res.write(chunk);
          if (!done) setTimeout(write, options.slowAudioMs);
          return;
        }
        if (!res.write(chunk)) return void res.once("drain", write);
      }
      res.end();
    };
    write();
  };
  const server: Server = createServer(async (req, res) => {
    if (options.writeDelayMs && req.method !== "GET") {
      // The change is made at once; its answer arrives later.
      const end = res.end.bind(res) as (...args: unknown[]) => ServerResponse;
      res.end = ((...args: unknown[]) => {
        setTimeout(() => end(...args), options.writeDelayMs);
        return res;
      }) as typeof res.end;
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    const asSam = req.headers.authorization === `Bearer ${SAM_TOKEN}`;
    const authorized = asSam || req.headers.authorization === `Bearer ${TOKEN}`;
    seen.push({ path: `${req.method} ${path}`, authorized });
    const body = req.method === "POST" || req.method === "PUT" || req.method === "PATCH" ? await readBody(req) : "";

    if (path === "/api/v1/system/info") return json(res, 200, { name: "Sonara", version: "9.9.9", api_version: "v1", setup_completed: true });
    if (path === "/api/v1/auth/oidc") return json(res, 200, { enabled: false, provider_name: null });
    if (path === "/api/v1/auth/demo") return json(res, 200, { enabled: false, guest_hours: null, restricted: {} });
    if (path === "/api/v1/auth/login" && req.method === "POST") {
      const { username, password } = JSON.parse(body || "{}") as { username?: string; password?: string };
      if ((username !== "zoey" && username !== "sam") || password !== "secret") return json(res, 401, { error: { code: "invalid_credentials", message: "Wrong user name or password." } });
      const sam = username === "sam";
      return json(res, 200, { ...me(sam), token: null }, { "set-cookie": `sonara_session=${sam ? SAM_TOKEN : TOKEN}; HttpOnly; Path=/; SameSite=Lax` });
    }
    if (path === "/api/v1/auth/logout" && req.method === "POST") {
      res.writeHead(204, { "set-cookie": "sonara_session=; Max-Age=0; Path=/" });
      return res.end();
    }

    if (!authorized) return json(res, 401, { error: { code: "not_authenticated", message: "Sign in first." } });

    if (path === "/api/v1/auth/me") return json(res, 200, me(asSam));
    if (path === "/api/v1/me" && req.method === "PATCH") {
      const patch = JSON.parse(body || "{}") as { history_enabled?: boolean };
      if (typeof patch.history_enabled === "boolean") historyEnabled = patch.history_enabled;
      return json(res, 200, me().user);
    }
    // An equalizer preset saved on the website (made in the advanced editor), and no songs with an EQ of their own.
    if (path === "/api/v1/me/eq-presets") {
      const bands = [
        { type: "lowshelf", freq: 90, gain: 3, q: 0.71, enabled: true },
        { type: "peaking", freq: 2500, gain: -2, q: 1.4, enabled: true },
        { type: "highshelf", freq: 9000, gain: -4, q: 0.71, enabled: true },
      ];
      return json(res, 200, { items: [{ id: "88888888-8888-4888-8888-888888888888", name: "Late night", bands, preamp_db: -2, created_at: "2026-11-30T00:00:00Z", updated_at: "2026-11-30T00:00:00Z" }] });
    }
    if (path === "/api/v1/me/track-eq/lookup") return json(res, 200, { items: [] });
    if (path === "/api/v1/me/history" && req.method === "DELETE") {
      plays = [];
      res.writeHead(204);
      return res.end();
    }
    if (path === "/api/v1/me/history") {
      const limit = Number(url.searchParams.get("limit") ?? 50);
      const start = Number(url.searchParams.get("cursor") ?? 0);
      const newest = [...plays].sort((a, b) => b.played_at.localeCompare(a.played_at));
      const items = newest.slice(start, start + limit);
      return json(res, 200, { items, next_cursor: start + limit < newest.length ? String(start + limit) : null });
    }
    if (path === `/api/v1/artwork/${ARTWORK_ID}`) {
      res.writeHead(200, { "content-type": "image/png", "content-length": COVER_PNG.length });
      return res.end(COVER_PNG);
    }
    if (path === `/api/v1/artwork/${ARTWORK_ID}/public-link`) return json(res, 200, { url: PUBLIC_COVER, absolute: true });
    if (path === "/api/v1/me/preferences" && req.method === "PUT") {
      preferences = { ...preferences, ...(JSON.parse(body || "{}") as Partial<typeof preferences>) };
      return json(res, 200, preferences);
    }
    if (path === "/api/v1/me/video-preferences") {
      if (req.method === "PUT") videoPreferences = { ...videoPreferences, ...(JSON.parse(body || "{}") as Partial<typeof videoPreferences>) };
      return json(res, 200, videoPreferences);
    }
    if (path === "/api/v1/me/library") return json(res, 200, { filter: "all", sort: "custom", items: library });
    if (path === "/api/v1/playlists" && req.method === "POST") {
      const { name, track_ids = [] } = JSON.parse(body || "{}") as { name: string; track_ids?: string[] };
      const id = newId();
      names.set(id, name);
      if (track_ids.length) songs.set(id, track_ids.map((trackId) => ({ id: newId(), track: TRACKS.find((t) => t.id === trackId)! })));
      library.push(entry("playlist", id, name, "Playlist · Zoey", ["play", "shuffle", "pin", "rename", "move", "delete", "open"]));
      return json(res, 201, playlistOut(id));
    }
    if (path === "/api/v1/playlists" && req.method === "GET") return json(res, 200, { folders: [], playlists: [...names.keys()].map(playlistOut), liked_count: 0 });
    const addTracks = /^\/api\/v1\/playlists\/([0-9a-f-]+)\/tracks$/.exec(path);
    if (addTracks && req.method === "POST") {
      const id = addTracks[1]!;
      const { track_ids = [] } = JSON.parse(body || "{}") as { track_ids?: string[] };
      const { before_entry_id } = JSON.parse(body || "{}") as { before_entry_id?: string };
      const list = songs.get(id) ?? [];
      const added = track_ids.map((trackId) => ({ id: newId(), track: TRACKS.find((t) => t.id === trackId)! }));
      const at = before_entry_id ? list.findIndex((e) => e.id === before_entry_id) : -1;
      list.splice(at >= 0 ? at : list.length, 0, ...added);
      songs.set(id, list);
      bump(id);
      return json(res, 200, { added: added.length, skipped_duplicates: 0, entry_ids: added.map((e) => e.id), playlist: playlistOut(id) });
    }
    const order = /^\/api\/v1\/playlists\/([0-9a-f-]+)\/order$/.exec(path);
    if (order && req.method === "PATCH") {
      const id = order[1]!;
      const { entry_ids = [], before_entry_id, after_entry_id } = JSON.parse(body || "{}") as { entry_ids?: string[]; before_entry_id?: string; after_entry_id?: string };
      const list = songs.get(id) ?? [];
      const moving = list.filter((e) => entry_ids.includes(e.id));
      const rest = list.filter((e) => !entry_ids.includes(e.id));
      const at = before_entry_id ? rest.findIndex((e) => e.id === before_entry_id) : after_entry_id ? rest.findIndex((e) => e.id === after_entry_id) + 1 : rest.length;
      rest.splice(at, 0, ...moving);
      songs.set(id, rest);
      bump(id);
      return json(res, 200, playlistOut(id));
    }
    const removeEntries = /^\/api\/v1\/playlists\/([0-9a-f-]+)\/entries\/remove$/.exec(path);
    if (removeEntries && req.method === "POST") {
      const id = removeEntries[1]!;
      const { entry_ids = [] } = JSON.parse(body || "{}") as { entry_ids?: string[] };
      songs.set(
        id,
        (songs.get(id) ?? []).filter((e) => !entry_ids.includes(e.id)),
      );
      bump(id);
      return json(res, 200, playlistOut(id));
    }
    const favorite = /^\/api\/v1\/me\/favorites\/track\/([0-9a-f-]+)$/.exec(path);
    if (favorite && (req.method === "PUT" || req.method === "DELETE")) {
      if (req.method === "PUT") liked.add(favorite[1]!);
      else liked.delete(favorite[1]!);
      res.writeHead(204);
      return res.end();
    }
    if (path === "/api/v1/downloads" && req.method === "GET") {
      const states = url.searchParams.getAll("state");
      const items = downloads
        .filter((d) => states.length === 0 || states.includes(d.state))
        .map(({ track: _track, ...d }) => ({ ...d, uploader: null, failure_kind: null, provider: "youtube", message: null }));
      return json(res, 200, { items, counts: {}, paused: false });
    }
    if (path === "/api/v1/search") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      // A query the server fails on, the way an unexpected server error answers.
      if (q === "boom") return json(res, 500, { error: { code: "internal_error", message: "An unexpected error occurred.", details: null, request_id: "req-boom-1" } });
      const found = TRACKS.filter((t) => t.title.toLowerCase().includes(q));
      // The best result: a song named exactly that.
      const exact = found.find((t) => t.title.toLowerCase() === q);
      return json(res, 200, { query: q, tracks: found, albums: [], artists: [], top: exact ? { kind: "track", id: exact.id } : null });
    }
    const playlistPath = /^\/api\/v1\/playlists\/([0-9a-f-]+)(\/entries)?$/.exec(path);
    if (playlistPath) {
      const id = playlistPath[1]!;
      if (playlistPath[2]) {
        const items = (songs.get(id) ?? []).map((e, i) => ({ id: e.id, position: String(i), added_at: "2026-11-30T00:00:00Z", added_by: USER_ID, added_by_user: null, track: e.track, unavailable_title: e.missing?.title ?? null, unavailable_artist: e.missing?.artist ?? null }));
        return json(res, 200, { items, next_cursor: null });
      }
      if (req.method === "PATCH") {
        const { name, description } = JSON.parse(body || "{}") as { name?: string; description?: string };
        if (name) {
          names.set(id, name);
          const found = library.find((e) => e.id === id);
          if (found) found.title = name;
        }
        if (description !== undefined) descriptions.set(id, description);
        bump(id);
      }
      if (req.method === "DELETE") {
        names.delete(id);
        library.splice(library.findIndex((e) => e.id === id), 1);
        res.writeHead(204);
        return res.end();
      }
      return names.has(id) ? json(res, 200, playlistOut(id)) : json(res, 404, { error: { code: "not_found", message: "No such playlist." } });
    }
    if (path === "/api/v1/playlist-folders" && req.method === "POST") {
      const { name } = JSON.parse(body || "{}") as { name: string };
      const id = newId();
      library.push(entry("folder", id, name, null, ["pin", "rename", "move", "delete"]));
      return json(res, 201, { id, name, parent_id: null, depth: 0, position: "a" });
    }
    if (path === "/api/v1/me/library/dividers" && req.method === "POST") {
      const { after } = JSON.parse(body || "{}") as { after?: string };
      const divider = { ...entry("divider", newId(), "Divider", null, ["remove"]) };
      divider.key = `divider:${divider.id}`;
      const at = after ? library.findIndex((e) => e.key === after) + 1 : library.length;
      library.splice(at, 0, divider);
      return json(res, 201, divider);
    }
    if (path === "/api/v1/me/library/items" && req.method === "DELETE") {
      const at = library.findIndex((e) => e.key === url.searchParams.get("key"));
      if (at >= 0) library.splice(at, 1);
      res.writeHead(204);
      return res.end();
    }
    if (path === "/api/v1/me/library/recent") return json(res, 200, { items: [entry("album", ALBUM_ID, "City Lights", ARTIST.name)] });
    if (path === "/api/v1/recommendations/home") {
      const mixes = [{ id: MIX.id, kind: MIX.kind, title: MIX.title, subtitle: MIX.subtitle, track_count: TRACKS.length, artwork_urls: [] }];
      return json(res, 200, {
        cold_start: false,
        sections: [
          { id: "made", title: "Made for you", subtitle: null, mixes, tracks: [] },
          { id: "new", title: "New in your library", subtitle: null, mixes: [], tracks: TRACKS },
        ],
      });
    }
    if (path === `/api/v1/mixes/${MIX.id}`) return json(res, 200, { ...MIX, tracks: TRACKS });
    if (path === `/api/v1/mixes/${MIX.id}/save` && req.method === "POST") {
      const id = newId();
      names.set(id, MIX.title);
      songs.set(id, TRACKS.map((t) => ({ id: newId(), track: t })));
      library.push(entry("playlist", id, MIX.title, "Playlist · Zoey", ["play", "shuffle", "pin", "rename", "move", "delete", "open"]));
      return json(res, 200, playlistOut(id));
    }
    if (path === `/api/v1/albums/${ALBUM_ID}`) {
      return json(res, 200, {
        id: ALBUM_ID,
        title: "City Lights",
        artist: ARTIST,
        year: 2026,
        album_type: "album",
        compilation: false,
        track_count: 2,
        duration_ms: 40_000,
        artwork_url: `/api/v1/artwork/${ARTWORK_ID}`,
        added_at: "2026-11-01T00:00:00Z",
        release_date: "2026-11-01",
        label: null,
        total_discs: 1,
        artwork_colors: null,
        tracks: TRACKS,
      });
    }
    const stream = /^\/api\/v1\/tracks\/([0-9a-f-]+)\/stream$/.exec(path);
    if (stream) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
      if (range) {
        const start = Number(range[1] || 0);
        const end = range[2] ? Math.min(Number(range[2]), audio.length - 1) : audio.length - 1;
        res.writeHead(206, { "content-type": "audio/wav", "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${audio.length}`, "content-length": String(end - start + 1) });
        return sendAudio(res, audio.subarray(start, end + 1));
      }
      res.writeHead(200, { "content-type": "audio/wav", "accept-ranges": "bytes", "content-length": String(audio.length) });
      return sendAudio(res, audio);
    }
    const lyricsPath = /^\/api\/v1\/tracks\/([0-9a-f-]+)\/lyrics(\/candidates|\/choose)?$/.exec(path);
    if (lyricsPath) {
      const trackId = lyricsPath[1]!;
      if (lyricsPath[2] === "/candidates") {
        const stored = lyricsOf(trackId);
        const current = {
          ...LRCLIB_CANDIDATE,
          id: "current",
          source: stored.source ?? "user",
          current: true,
          provider_id: null,
          title: null,
          artist: null,
          album: null,
          signature: false,
          kind: stored.synced ? "synced" : "plain",
          synced: stored.synced,
          lines: stored.lines,
          plain: stored.plain,
          locked: stored.locked,
        };
        return json(res, 200, { track_id: trackId, duration_ms: 20_000, items: [current, LRCLIB_CANDIDATE], lrclib: "ok", lrclib_error: null });
      }
      if (lyricsPath[2] === "/choose" && req.method === "POST") {
        lyricsStore.set(trackId, { ...LYRICS, track_id: trackId, source: "lrclib", synced: false, lines: [], plain: LRCLIB_CANDIDATE.plain, locked: true });
        return json(res, 200, lyricsOf(trackId));
      }
      if (req.method === "PUT") {
        const { lrc, plain, instrumental } = JSON.parse(body || "{}") as { lrc?: string; plain?: string; instrumental?: boolean };
        const lines = (lrc ?? "")
          .split("\n")
          .map((line) => /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(line.trim()))
          .filter((m): m is RegExpExecArray => m !== null)
          .map((m) => ({ time_ms: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), text: m[3]!, words: [] as never[] }));
        lyricsStore.set(trackId, {
          ...LYRICS,
          track_id: trackId,
          status: instrumental ? "instrumental" : "found",
          source: "user",
          synced: Boolean(lrc),
          lines,
          plain: lrc ? null : (plain ?? null),
          lrc: lrc ?? null,
          locked: true,
        });
        return json(res, 200, lyricsOf(trackId));
      }
      if (req.method === "DELETE") {
        lyricsStore.delete(trackId);
        return json(res, 200, lyricsOf(trackId));
      }
      return json(res, 200, lyricsOf(trackId));
    }
    if (/^\/api\/v1\/tracks\/[0-9a-f-]+\/videos$/.test(path)) return json(res, 200, { items: [], kinds: [] });
    if (path === "/api/v1/playback/queue" && req.method === "GET") return json(res, 404, { error: { code: "not_found", message: "No queue yet." } });
    if (path === "/api/v1/playback/queue") {
      return json(res, 200, { tracks: [], current_index: 0, position_ms: 0, shuffle: false, repeat_mode: "off", context: null, version: 1, updated_at: "2026-11-30T00:00:00Z" });
    }
    if (path === "/api/v1/playback/events") {
      reports.push({ ...(JSON.parse(body || "{}") as PlayReport), late: false });
      return json(res, 200, { recorded: true });
    }
    if (path === "/api/v1/playback/events/batch") {
      const { events = [] } = JSON.parse(body || "{}") as { events?: PlayReport[] };
      reports.push(...events.map((event) => ({ ...event, late: true })));
      return json(res, 200, { results: events.map((event) => ({ client_event_id: event.client_event_id, recorded: true })) });
    }
    if (path === "/api/v1/playback/diagnostics") return json(res, 200, { recorded: true });
    if (path === "/api/v1/devices" && req.method === "POST") {
      const device = JSON.parse(body || "{}") as { name?: string; device_type?: string };
      return json(res, 201, { id: "66666666-6666-4666-8666-666666666666", name: device.name, device_type: device.device_type, client_name: null, client_version: null, quality_override: null, last_active_at: null, created_at: "2026-11-30T00:00:00Z", online: true, active: false });
    }
    if (path === "/api/v1/me/favorites/tracks") return json(res, 200, { items: [], next_cursor: null });
    return json(res, 404, { error: { code: "not_found", message: "Not in the test server." } });
  });
  // The Connect socket isn't faked: refuse upgrades so the player just keeps retrying.
  server.on("upgrade", (_req, socket) => socket.destroy());
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  const address = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${address.port}`,
    seen,
    preferences: () => preferences,
    playlistTitles: (name) => (songs.get(idFor(name) ?? "") ?? []).map((e) => (e.track ? e.track.title : `<${e.missing?.title}>`)),
    addMissing: (name, title, artist) => {
      const id = idFor(name)!;
      songs.set(id, [...(songs.get(id) ?? []), { id: newId(), track: null, missing: { title, artist } }]);
      bump(id);
    },
    addDownload: (name, title, artist) => {
      const id = newId();
      downloads.push({ id, state: "downloading", progress: 0.42, title, artist, target_playlist_id: idFor(name)!, track: TRACKS.find((t) => t.title === title) ?? TRACKS[1]! });
      return id;
    },
    finishDownload: (downloadId) => {
      const download = downloads.find((d) => d.id === downloadId)!;
      download.state = "completed";
      const list = songs.get(download.target_playlist_id) ?? [];
      songs.set(download.target_playlist_id, [...list, { id: newId(), track: download.track }]);
      bump(download.target_playlist_id);
    },
    playlistDescription: (name) => descriptions.get(idFor(name) ?? ""),
    videoPreferences: () => videoPreferences,
    openStreams: () => openStreams,
    likedTracks: () => [...liked],
    setLyrics: (trackId, lines, spacingMs = 4000) => {
      lyricsStore.set(trackId, { ...LYRICS, track_id: trackId, lines: lines.map((text, i) => ({ time_ms: i * spacingMs, text, words: [] })), locked: true });
    },
    addPlay: (trackId, minutesAgo) => {
      const track = TRACKS.find((t) => t.id === trackId)!;
      plays.push({ played_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(), played_ms: track.duration_ms, completed: true, track });
    },
    historyEnabled: () => historyEnabled,
    reports: () => [...reports],
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}

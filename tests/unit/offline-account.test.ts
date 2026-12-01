import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ net: {}, protocol: {} }));

const { OfflineStore } = await import("../../src/main/offline-store");

const ORIGIN = "https://music.example.com";
const TRACK = "44444444-4444-4444-8444-444444444441";
const ART = "/api/v1/artwork/55555555-5555-4555-8555-555555555555?size=128";

/** A server folder with one song and one cover downloaded by `user-a`. */
function downloadsOfA(): string {
  const root = mkdtempSync(join(tmpdir(), "sonara-offline-"));
  const dir = join(root, createHash("sha256").update(ORIGIN).digest("hex").slice(0, 32));
  mkdirSync(join(dir, "tracks"), { recursive: true });
  mkdirSync(join(dir, "art"), { recursive: true });
  writeFileSync(join(dir, "tracks", TRACK), Buffer.alloc(16));
  writeFileSync(join(dir, "art", "cover.webp"), Buffer.alloc(8));
  const track = { id: TRACK, title: "Night Drive", artists: [], album: null, duration_ms: 1000, artwork_url: null, stream_url: `/api/v1/tracks/${TRACK}/stream` };
  writeFileSync(
    join(dir, "index.json"),
    JSON.stringify({
      version: 1,
      user: { id: "user-a", username: "a", display_name: "A" },
      collections: [{ key: "liked", kind: "liked", id: null, name: "Liked Songs", artworkUrl: null, trackIds: [TRACK], savedAt: 1, quality: "original" }],
      tracks: { [TRACK]: { id: TRACK, size: 16, quality: "original", savedAt: 1, type: "audio/mpeg", track } },
      art: { [ART]: { file: "cover.webp", type: "image/webp" } },
    }),
  );
  return root;
}

describe("downloads belong to the account that made them", () => {
  it("play and show only while that account is signed in", () => {
    const store = new OfflineStore(downloadsOfA(), () => undefined);
    store.useServer(ORIGIN);

    // Signed out (or not confirmed yet): nothing plays, nothing shows.
    expect(store.serveTrack(TRACK, null)).toBeNull();
    expect(store.serveArt(ART)).toBeNull();
    expect(store.hasTrack(TRACK)).toBe(false);
    expect(store.state()).toMatchObject({ user: null, collections: [], tracks: [], bytes: 0, folder: null });

    // Someone else signed in.
    store.setAccount("user-b");
    expect(store.serveTrack(TRACK, "bytes=0-3")).toBeNull();
    expect(store.state().collections).toEqual([]);

    // The person who downloaded them.
    store.setAccount("user-a");
    expect(store.serveTrack(TRACK, "bytes=0-3")?.status).toBe(206);
    expect(store.serveArt(ART)?.status).toBe(200);
    expect(store.state().collections).toHaveLength(1);

    // Signing out locks them again.
    store.setAccount(null);
    expect(store.serveTrack(TRACK, null)).toBeNull();
  });

  it("are only made for the signed-in account", () => {
    const store = new OfflineStore(downloadsOfA(), () => undefined);
    store.useServer(ORIGIN);
    store.setAccount("user-a");
    const fetch = vi.fn();
    store.save({ kind: "album", id: "x", name: "Other", artworkUrl: null, tracks: [], quality: "original", formats: [], user: { id: "user-b", username: "b", display_name: "B" } }, fetch);
    expect(store.state().progress).toEqual({});
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("saving downloads (Phase 34)", () => {
  const user = { id: "user-a", username: "a", display_name: "A" };
  const song = (id: string, mediaKey: string | null) => ({ id, title: id, artists: [], album: null, duration_ms: 1000, artwork_url: null, stream_url: `/api/v1/tracks/${id}/stream`, ...(mediaKey ? { media_key: mediaKey } : {}) });
  const answer = (status: number, body: string, headers: Record<string, string> = {}) => ({ status, headers: { "content-type": status === 200 ? "audio/mpeg" : "application/json", ...headers }, body: Readable.from([Buffer.from(body)]), abort: () => undefined });

  it("downloads a song again when its file changed on the server, and asks for it as an offline download", async () => {
    const store = new OfflineStore(downloadsOfA(), () => undefined);
    store.useServer(ORIGIN);
    store.setAccount("user-a");
    const paths: string[] = [];
    const fetch = vi.fn(async (path: string) => {
      paths.push(path);
      return answer(200, "new audio", { "x-sonara-media-key": "file1.v2.flac" });
    });
    // Saved before with no key: nothing tells it changed, so it isn't fetched.
    store.save({ kind: "liked", id: null, name: "Liked Songs", artworkUrl: null, tracks: [song(TRACK, "file1.v2.flac")], quality: "original", formats: [], user }, fetch);
    await store.idle();
    expect(fetch).not.toHaveBeenCalled();
    // A key on both sides that differs: downloaded again, and the new key kept.
    (store as unknown as { index: { tracks: Record<string, { media_key?: string }> } }).index.tracks[TRACK]!.media_key = "file1.v1.flac";
    store.save({ kind: "liked", id: null, name: "Liked Songs", artworkUrl: null, tracks: [song(TRACK, "file1.v2.flac")], quality: "original", formats: [], user }, fetch);
    await store.idle();
    expect(paths).toHaveLength(1);
    expect(paths[0]).toContain("purpose=offline");
    expect(store.state().tracks[0]?.media_key).toBe("file1.v2.flac");
  });

  it("says why the server refused, and stops asking when the refusal is for every song", async () => {
    const store = new OfflineStore(downloadsOfA(), () => undefined);
    store.useServer(ORIGIN);
    store.setAccount("user-a");
    const fetch = vi.fn(async () => answer(403, JSON.stringify({ error: { code: "offline_disabled", message: "Offline downloads are turned off on this server." } })));
    const tracks = ["a", "b", "c"].map((c) => song(`66666666-6666-4666-8666-66666666666${c}`, null));
    store.save({ kind: "album", id: "77777777-7777-4777-8777-777777777777", name: "City Lights", artworkUrl: null, tracks, quality: "standard", formats: [], user }, fetch);
    await store.idle();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.state().problem).toBe("3 of 3 tracks in “City Lights” couldn’t be downloaded. Offline downloads are turned off on this server.");
  });
});

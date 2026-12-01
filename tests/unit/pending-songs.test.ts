import { describe, expect, it } from "vitest";
import { downloadStatus, isUnderway, pendingSongs, slotStatus } from "../../src/renderer/features/library/pending-songs";
import type { Download, PlaylistEntry, SubscriptionEntry } from "../../src/renderer/lib/api/types";

const entry = (id: string, track: { id: string } | null, title?: string, artist?: string) =>
  ({ id, track, unavailable_title: title ?? null, unavailable_artist: artist ?? null, external: null }) as unknown as PlaylistEntry;
const sub = (title: string, artists: string[], status: SubscriptionEntry["status"]) => ({ title, artists, status }) as SubscriptionEntry;

describe("pending songs in a playlist", () => {
  it("keeps songs that aren't in the library in their place, with what the subscription says about them", () => {
    const entries = [entry("e1", { id: "t1" }), entry("e2", null, "Midnight Drive", "Nova Lines"), entry("e3", { id: "t3" }), entry("e4", null, "Afterglow", "Nova Lines")];
    const songs = pendingSongs(entries, [sub("Midnight drive", ["Nova Lines"], "acquiring"), sub("Afterglow", ["Nova Lines"], "unmatched")], []);
    expect(songs.map((s) => [s.title, s.before, s.status.label])).toEqual([
      ["Midnight Drive", 1, "Downloading"],
      ["Afterglow", 2, "Not in your library"],
    ]);
    expect(songs[0]?.entryId).toBe("e2");
  });

  it("puts downloads into the playlist last, with their progress", () => {
    const download = { id: "d1", state: "downloading", progress: 0.42, title: "Neon Rain", artist: null, uploader: "Nova Lines" } as Download;
    const songs = pendingSongs([entry("e1", { id: "t1" })], [], [download]);
    expect(songs).toEqual([{ key: "download:d1", before: 1, title: "Neon Rain", artist: "Nova Lines", status: { label: "Downloading 42%", tone: "working" } }]);
  });

  it("says which statuses will change on their own", () => {
    expect(isUnderway(downloadStatus({ state: "queued", progress: null }))).toBe(true);
    expect(isUnderway(downloadStatus({ state: "failed", progress: null }))).toBe(false);
    expect(isUnderway(slotStatus({ status: "awaiting_approval" }))).toBe(true);
    expect(isUnderway(slotStatus(undefined))).toBe(false);
  });
});

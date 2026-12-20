import { describe, expect, it } from "vitest";
import { playSource } from "../../src/renderer/features/player/play-source";

const ID = "22222222-2222-4222-8222-222222222222";

describe("what music is started from", () => {
  it("is what its list says by itself, whichever page is open", () => {
    expect(playSource({ type: "mix", id: "daily-1" }, "/")).toEqual({ kind: "mix", ref: "daily-1" });
    expect(playSource({ type: "radio", id: `track:${ID}` }, "/search?q=rain")).toEqual({ kind: "radio", ref: `track:${ID}` });
    expect(playSource({ type: "search", id: null }, "/")).toEqual({ kind: "search" });
    expect(playSource({ type: "history", id: null }, "/library")).toEqual({ kind: "history" });
  });

  it("is the page for a list that can be played from anywhere", () => {
    const album = { type: "album", id: ID };
    expect(playSource(album, `/album/${ID}`)).toEqual({ kind: "library" });
    expect(playSource(album, "/search?q=rain")).toEqual({ kind: "search" });
    expect(playSource(album, `/artist/${ID}`)).toEqual({ kind: "artist_page" });
    expect(playSource({ type: "playlist", id: ID }, `/playlist/${ID}`)).toEqual({ kind: "playlist", ref: ID });
    expect(playSource(null, "/mix/daily%2D1")).toEqual({ kind: "mix", ref: "daily-1" });
    expect(playSource({ type: "liked", id: null }, "/liked")).toEqual({ kind: "library" });
    expect(playSource(album, "/downloads")).toEqual({ kind: "library" });
  });

  it("stays unknown where nothing says", () => {
    expect(playSource({ type: "home", id: null }, "/")).toBeNull();
    expect(playSource(null, "/settings")).toBeNull();
  });
});

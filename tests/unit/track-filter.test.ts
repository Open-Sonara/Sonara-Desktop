import { describe, expect, it } from "vitest";
import { matchesFilter } from "../../src/renderer/features/library/track-filter";

const song = { title: "Señorita", artists: [{ id: "1", name: "Aurora Lane" }], album: { id: "2", title: "City Lights" } };

describe("matchesFilter", () => {
  it("matches every word in the title, artists or album, ignoring case and accents", () => {
    expect(matchesFilter(song, "senorita")).toBe(true);
    expect(matchesFilter(song, "AURORA city")).toBe(true);
    expect(matchesFilter(song, "lights señ")).toBe(true);
    expect(matchesFilter(song, "aurora night")).toBe(false);
  });

  it("matches everything for an empty search", () => {
    expect(matchesFilter(song, "   ")).toBe(true);
  });

  it("copes with a song without an album", () => {
    expect(matchesFilter({ ...song, album: null }, "lights")).toBe(false);
  });
});

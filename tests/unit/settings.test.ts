import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, forgetServer, MAX_SERVERS, parseSettings, rememberServer, SettingsStore } from "../../src/main/settings";

const NOW = new Date("2026-11-30T12:00:00.000Z");

describe("parseSettings", () => {
  it("falls back to the defaults for missing or broken data", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("nope")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ closeToTray: "yes", zoomLevel: "big", window: { x: 1 } })).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid servers only, without duplicates", () => {
    const parsed = parseSettings({
      servers: [
        { origin: "https://music.example.com", version: "1.2.0", addedAt: "2026-11-01T00:00:00Z" },
        { origin: "https://music.example.com" },
        { origin: "https://music.example.com/path" },
        { origin: "javascript:alert(1)" },
        { origin: "http://192.168.1.20:8080", lastUsedAt: "bad date" },
      ],
      current: "http://192.168.1.20:8080",
    });
    expect(parsed.servers.map((s) => s.origin)).toEqual(["https://music.example.com", "http://192.168.1.20:8080"]);
    expect(parsed.servers[1]!.lastUsedAt).toBeNull();
    expect(parsed.current).toBe("http://192.168.1.20:8080");
  });

  it("drops a current server that isn't saved", () => {
    expect(parseSettings({ servers: [], current: "https://music.example.com" }).current).toBeNull();
  });

  it("keeps hardware acceleration on unless it was turned off", () => {
    expect(parseSettings({}).hardwareAcceleration).toBe(true);
    expect(parseSettings({ hardwareAcceleration: "no" }).hardwareAcceleration).toBe(true);
    expect(parseSettings({ hardwareAcceleration: false }).hardwareAcceleration).toBe(false);
    // Showing what plays on Discord shares it: off until turned on.
    expect(parseSettings({}).discordPresence).toBe(false);
    expect(parseSettings({ discordPresence: "yes" }).discordPresence).toBe(false);
    expect(parseSettings({ discordPresence: true }).discordPresence).toBe(true);
    // The cover comes with it unless turned off.
    expect(parseSettings({}).discordCover).toBe(true);
    expect(parseSettings({ discordCover: false }).discordCover).toBe(false);
  });

  it("caps the zoom level", () => {
    expect(parseSettings({ zoomLevel: 40 }).zoomLevel).toBe(5);
  });
});

describe("rememberServer / forgetServer", () => {
  it("puts the newest server first and makes it current", () => {
    let s = rememberServer(DEFAULT_SETTINGS, "https://a.example", "1.0.0", NOW);
    s = rememberServer(s, "https://b.example", "1.1.0", NOW);
    s = rememberServer(s, "https://a.example", null, NOW);
    expect(s.servers.map((x) => x.origin)).toEqual(["https://a.example", "https://b.example"]);
    expect(s.servers[0]).toMatchObject({ version: "1.0.0", lastUsedAt: NOW.toISOString() });
    expect(s.current).toBe("https://a.example");
  });

  it(`keeps at most ${MAX_SERVERS}`, () => {
    let s = DEFAULT_SETTINGS;
    for (let i = 0; i < MAX_SERVERS + 5; i++) s = rememberServer(s, `https://s${i}.example`, null, NOW);
    expect(s.servers).toHaveLength(MAX_SERVERS);
  });

  it("forgetting the current server clears it", () => {
    const s = forgetServer(rememberServer(DEFAULT_SETTINGS, "https://a.example", null, NOW), "https://a.example");
    expect(s.servers).toEqual([]);
    expect(s.current).toBeNull();
  });
});

describe("SettingsStore", () => {
  it("saves and reloads", () => {
    const file = join(mkdtempSync(join(tmpdir(), "sonara-settings-")), "settings.json");
    const store = new SettingsStore(file);
    store.update((s) => rememberServer(s, "https://music.example.com", "1.2.0", NOW));
    expect(JSON.parse(readFileSync(file, "utf8")).current).toBe("https://music.example.com");
    expect(new SettingsStore(file).get().current).toBe("https://music.example.com");
  });

  it("starts from the defaults when the file is corrupt", () => {
    const file = join(mkdtempSync(join(tmpdir(), "sonara-settings-")), "settings.json");
    writeFileSync(file, "{ not json");
    expect(new SettingsStore(file).get()).toEqual(DEFAULT_SETTINGS);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { knownListener, rememberListener } from "../../src/renderer/features/player/known-listener";

const HOME = "https://music.example.com";
const WORK = "http://10.0.0.2:8080";

describe("who was last signed in on a server", () => {
  const stored = new Map<string, string>();
  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is remembered for each server, until they sign out there", () => {
    expect(knownListener(HOME)).toBeNull();
    rememberListener(HOME, { id: "zoey", version: 2 });
    rememberListener(WORK, { id: "sam", version: 1 });
    expect(knownListener(HOME)).toEqual({ id: "zoey", version: 2 });
    rememberListener(HOME, null);
    expect(knownListener(HOME)).toBeNull();
    expect(knownListener(WORK)).toEqual({ id: "sam", version: 1 });
  });

  it("is nobody when what's stored can't be read", () => {
    stored.set("sonara.desktop.listeners", "not json");
    expect(knownListener(HOME)).toBeNull();
    stored.set("sonara.desktop.listeners", JSON.stringify({ [HOME]: { id: 5 } }));
    expect(knownListener(HOME)).toBeNull();
    stored.set("sonara.desktop.listeners", "null");
    expect(knownListener(HOME)).toBeNull();
  });
});
